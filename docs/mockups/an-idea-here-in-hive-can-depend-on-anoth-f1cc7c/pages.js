// The mockup's pages, drawn with the app's own class names (app.css).

// ---- The header and New idea -----------------------------------------------------------------------------------------

function newIdeaForm() {
  var p = PICK.fresh, held = startReason(p.ids, p.own) !== null;
  return '<form class="NewIdea_form" aria-label="New idea"><div class="NewIdea_fields">' +
    '<label class="NewIdea_field">Project<select class="NewIdea_control" id="ni-project">' +
    PROJECTS.map(function (x) { return "<option" + (x.id === niText.project ? " selected" : "") + ">" + x.id + "</option>"; }).join("") + "</select></label>" +
    '<label class="NewIdea_field">Title<input type="text" class="NewIdea_control" id="ni-title" value="' + esc(niText.title) + '"></label>' +
    '<label class="NewIdea_field">Idea<textarea class="NewIdea_control" id="ni-text" rows="3">' + esc(niText.text) + "</textarea></label>" +
    picker("fresh") + "</div>" +
    '<div class="NewIdea_actions">' + btn("Add", { variant: "primary", act: "ni-close" }) + btn("Add & start", { icon: "laneActions.start", id: "add-start", act: "ni-close", disabled: held }) + btn("Cancel", { act: "ni-close" }) + "</div>" +
    '<p class="NewIdea_note" id="add-note"' + (held ? "" : " hidden") + ">Add & start is greyed until then.</p></form>";
}

var HIVE_CELLS = ["16.00,2.63 22.06,6.13 22.06,13.13 16.00,16.63 9.94,13.13 9.94,6.13", "8.64,15.38 14.70,18.88 14.70,25.88 8.64,29.38 2.58,25.88 2.58,18.88", "23.36,15.38 29.42,18.88 29.42,25.88 23.36,29.38 17.30,25.88 17.30,18.88"];

function header() {
  var count = landed === 3 ? 2 : 1;
  var open = view === "new";
  var small = phone.matches;
  var hive = '<svg class="HiveMark_mark" viewBox="0 0 32 32" aria-hidden="true">' + HIVE_CELLS.map(function (pts, i) {
    return '<polygon class="' + (i ? "HiveMark_cell" : "HiveMark_accent") + '" points="' + pts + '" stroke-width="1.5" stroke-linejoin="round"/>';
  }).join("") + "</svg>";
  var here = function (v) { return view === v ? ' aria-current="page"' : ""; };
  var usage = '<a class="UsageMeter_meter" href="#">' + icon("navigation.usage", "lg", "UsageMeter_gauge") + [["Session", "24%"], ["Week", "41%"]].map(function (w) {
    return '<span class="UsageMeter_window"><span class="UsageMeter_label">' + w[0] + '</span><span class="UsageMeter_percent">' + w[1] + "</span></span>";
  }).join("") + "</a>";
  var filter = '<button type="button" class="Button_button ProjectFilter_button" data-compact="true">' + icon("navigation.projects-filter") + '<span class="ProjectFilter_label">All projects</span>' + icon("controls.expand", "md") + "</button>";
  var row = '<a class="Header_name" href="#home">' + hive + (small ? "" : "<span>Claude Hive</span>") + "</a>" +
    '<nav class="Header_nav"><a class="Header_link" href="#home"' + here("home") + '>Home<span class="Header_count">' + count + "</span></a>" +
    (small ? "" : '<a class="Header_link" href="#board"' + here("board") + ">Board</a>") + "</nav>" + (small ? "" : filter) +
    '<div class="Header_right">' + (small ? "" : usage) + '<div class="NewIdea_wrap">' +
    '<button type="button" class="Button_button NewIdea_trigger" data-variant="primary" data-compact="true"' + (small ? ' data-icon-only="true" aria-label="New idea"' : "") + ' aria-expanded="' + open + '" data-act="ni-toggle">' + icon("navigation.new-idea") + (small ? "" : "New idea") + "</button>" +
    (open && small ? '<div class="NewIdea_scrim" data-act="ni-close"></div>' : "") + (open ? newIdeaForm() : "") + "</div>" +
    '<button type="button" class="IconButton_button" aria-label="Menu">' + icon("navigation.menu") + "</button>" + (small ? "" : '<span class="Header_version">v0.9.1</span>') + "</div>";
  return '<header class="Header_header" data-shell>' + (small ? '<div class="Header_phoneRow">' + row + "</div>" : row) + "</header>";
}

// ---- The Ideas page --------------------------------------------------------------------------------------------------

function ideaItem(c) {
  if (editing === c.id) {
    return '<li class="IdeaItem_idea"><form class="IdeaItem_form" aria-label="Edit this idea">' +
      '<label class="IdeaItem_field">Title<input type="text" class="IdeaItem_control" value="' + esc(c.title) + '"></label>' +
      '<label class="IdeaItem_field">Idea<textarea class="IdeaItem_control" rows="4">' + esc(c.text) + "</textarea></label>" +
      picker("edit") +
      '<div class="IdeaItem_actions">' + btn("Save", { variant: "primary", id: "save-edit", act: "edit-save", disabled: sameIds(PICK.edit.ids, c.waits) }) + btn("Cancel", { act: "edit-cancel" }) + "</div></form></li>";
  }
  var why = startReason(c.waits, c.project);
  var ready = c.waits.length > 0 && !why;
  return '<li class="IdeaItem_idea"><div class="IdeaItem_head"><a class="IdeaItem_title" href="' + cardHref(c.id) + '">' + esc(c.title) + "</a>" +
    (ready ? '<span class="Badge_badge" data-tone="needs-you">' + icon("badges.needs-you", "md") + "Needs you</span>" : "") + "</div>" +
    waitsList(c, "page") + '<p class="IdeaItem_text">' + esc(c.text) + "</p>" +
    (c.chat ? '<p class="IdeaItem_from">From the chat <a href="#">' + esc(c.chat) + "</a></p>" : "") +
    '<div class="IdeaItem_actions">' + btn("Start", { variant: "primary", icon: "laneActions.start", disabled: !!why, title: why }) + btn("Edit", { act: "edit:" + c.id }) +
    '<button type="button" class="IdeaItem_delete">Delete</button></div>' +
    (why ? '<p class="IdeaItem_reason">' + esc(why) + "</p>" : "") + "</li>";
}

function ideasPage() {
  var p = project("claurity");
  var ideas = CARDS.filter(function (c) { return c.project === p.id && c.lane === "ideas"; });
  return header() + '<main class="PIdeas_main"><div class="PIdeas_head"><p class="PIdeas_project">' + mark(p, "md") + p.id + '</p><div class="PIdeas_titleLine"><h1 class="PIdeas_title">Ideas</h1><span class="PIdeas_count">' + ideas.length + "</span></div></div>" +
    '<form class="AddIdea_idea"><input type="text" class="AddIdea_input" placeholder="Add an idea" aria-label="Add an idea to claurity"></form>' +
    '<ul class="PIdeas_list">' + ideas.map(ideaItem).join("") + "</ul></main>";
}

// ---- The Board, by project -------------------------------------------------------------------------------------------

function tile(c) {
  var title = '<span class="CardTile_titleText" title="' + esc(c.title) + '">' + esc(c.title) + "</span></button>";
  var open = '<button type="button" class="CardTile_title" data-href="' + cardHref(c.id) + '">';
  if (c.lane === "ideas") {
    var why = startReason(c.waits, c.project);
    var ready = c.waits.length > 0 && !why;
    return '<article class="CardTile_tile" data-opens="true"' + (ready ? ' data-state="needs-you"' : "") + ">" + open +
      (ready ? '<span class="CardTile_stateIcon">' + icon("badges.needs-you", "md") + "</span>" : "") + title + waitsList(c, "tile") +
      '<div class="CardTile_meta">' + btn("Start", { size: "sm", variant: "primary", icon: "laneActions.start", disabled: !!why, title: why }) + '<button type="button" class="CardTile_delete">Delete</button></div></article>';
  }
  return '<article class="CardTile_tile" data-opens="true" data-state="' + (c.state || "working") + '">' + open + title + '<span class="CardTile_laneName">' + laneName(c.lane) + '</span><div class="CardTile_meta">' +
    track(c.lane, { compact: true, state: c.state }) + '<button type="button" class="CardTile_delete">Delete</button></div></article>';
}

function inProject(id, lanes) {
  return CARDS.filter(function (c) { return c.project === id && lanes(c.lane); });
}
function going(lane) { return lane !== "ideas" && lane !== "done"; }

function boardPage() {
  var fit = Math.max(1, Math.floor((window.innerWidth - 48) / 416));
  return header() + '<main class="PBoard_main"><div class="PBoard_toolbar"><div class="PBoard_heading"><h1 class="PBoard_title">Board</h1></div></div><div class="PBoard_panels" data-cols="' + (fit >= 4 ? 4 : fit >= 2 ? 2 : 1) + '">' +
    ["clau-appkit", "clauday", "claurity", "clausubs"].map(function (id) {
      var p = project(id), busy = inProject(id, going);
      var ideas = inProject(id, function (l) { return l === "ideas"; }), done = inProject(id, function (l) { return l === "done"; });
      return '<section class="ProjectPanel_panel"><div class="ProjectHeading_heading"><div class="ProjectHeading_top"><h2 class="ProjectHeading_name">' + mark(p, "lg") + '<span class="ProjectHeading_nameText">' + id + "</span></h2>" + btn("Chat", { size: "sm" }) + '</div><p class="ProjectHeading_path">' + p.path + "</p></div>" +
        (busy.length ? '<div class="ProjectPanel_cards">' + busy.map(tile).join("") + "</div>" : "") +
        '<div class="ProjectPanel_section"><h3 class="ProjectPanel_sectionName">Ideas</h3><form class="AddIdea_idea"><input type="text" class="AddIdea_input" placeholder="Add an idea" aria-label="Add an idea"></form><div class="ProjectPanel_cards">' + ideas.map(tile).join("") + "</div></div>" +
        (done.length ? '<div class="ProjectPanel_landed">' + btn('<span><span class="ProjectPanel_landedCount">' + done.length + "</span> landed</span>", { size: "sm", cls: "ProjectPanel_landedToggle" }) + "</div>" : "") + "</section>";
    }).join("") + "</div></main>";
}

// ---- The card page ---------------------------------------------------------------------------------------------------

function deleteQuestion(c) {
  var all = waiters(c.id);
  var mine = all.filter(function (id) { return card(id).project === c.project; });
  var others = all.filter(function (id) { return card(id).project !== c.project; });
  var li = function (id) { return "<li>" + from(card(id), c.project) + esc(card(id).title) + "</li>"; };
  return '<div class="DeleteCard_panel" role="group" aria-label="Delete this card"><p>Delete this card? Its worktree and the branch hive/screens-paint-their-own-ground-4b1c9e are removed, and its history is deleted. Work that isn\'t on main is lost. ' +
    (mine.length === 1 ? "This idea waits for it, and is deleted too:" : "These " + mine.length + " ideas wait for it, and are deleted too:") + '</p><ul class="WaitsForLine_chain">' + mine.map(li).join("") + "</ul>" +
    "<p>" + (others.length === 1 ? "This idea in another project stays, and no longer waits for it:" : "These " + others.length + " ideas in other projects stay, and no longer wait for it:") + '</p><ul class="WaitsForLine_chain">' + others.map(li).join("") + "</ul>" +
    '<div class="DeleteCard_actions">' + btn("Delete", { variant: "danger", act: "del-cancel" }) + btn("Cancel", { act: "del-cancel" }) + "</div></div>";
}

function cardMenu(withDelete) {
  var item = function (ic, name, danger) {
    return '<li><button type="button" class="CardMenu_item"' + (danger ? ' data-danger="true"' : "") + ' data-act="' + (danger && withDelete ? "del" : "menu") + '">' + icon(ic, "lg", "CardMenu_itemIcon") + '<span class="CardMenu_itemName">' + name + "</span></button></li>";
  };
  return '<div class="CardMenu_wrap"><button type="button" class="IconButton_button" aria-label="Card menu" aria-expanded="' + menuOpen + '" data-act="menu">' + icon("navigation.menu") + "</button>" +
    (menuOpen ? '<ul class="CardMenu_list">' + item("navigation.history", "History") + (withDelete ? item("navigation.sessions", "Sessions") + '<li class="CardMenu_rule"></li>' + item("cardControls.park", "Park") : "") + item("cardControls.delete", "Delete card", true) + "</ul>" : "") + "</div>";
}

function cardFrame(c, lane, state, line, columns, extra) {
  var p = project(c.project);
  return '<div class="PCard_page">' + header() + '<main class="PCard_main"><div class="PCard_top"><div class="PCard_titleGroup"><span class="PCard_project">' + mark(p, "md") + '<span class="PCard_projectName">' + p.id + '</span></span><div class="CardTitle_wrap"><h1 class="CardTitle_title"><span class="CardTitle_line">' + esc(c.title) + "</span></h1></div></div>" +
    cardMenu(c.id === "kit-ground") + '<div class="PCard_endGroup">' + track(lane, { state: state }) + "</div>" + (line || "") + (extra || "") + "</div>" + columns + "</main></div>";
}

function bubble(who, text) {
  var you = who === "You";
  return '<div class="ChatBubble_row"' + (you ? ' data-from="you"' : "") + '><span class="ChatBubble_label">' + who + '</span><div class="ChatBubble_bubble"' + (you ? ' data-from="you"' : ' data-session="true"') + "><div>" + esc(text) + "</div></div></div>";
}
function laneBar(buttons, reason, reasonId) {
  return '<div class="PCard_bar"><div class="LaneBar_bar"><div class="LaneBar_row"><div class="LaneActionButtons_buttons">' + buttons + "</div></div>" + (reason === undefined ? "" : '<p class="LaneBar_reason"' + (reasonId ? ' id="' + reasonId + '"' : "") + ">" + esc(reason) + "</p>") + "</div></div>";
}

function cardPage() {
  var c = card(SUBJECT), p = PICK.card;
  var why = startReason(p.ids, p.own);
  var line = waitsList(c, "card");
  var chat = panel("Project chat", '<div class="PCard_stack">' + bubble("You", "What is left before Claurity goes live?") +
    bubble("Claude", "Two fixes, the release and the first sync. The sync reads Clauday's days, so the card that moves Claurity off Daylio comes first. The kit card that makes screens paint their own ground settles one of the fixes.") +
    bubble("You", "Make it an idea, and let it wait for both.") + '<a href="#">Open the chat</a></div>', "PCard_chatArea");
  var work = panel("Idea", '<div class="IdeaPanel_form"><label class="IdeaPanel_field">Title<input type="text" class="IdeaPanel_control" value="' + esc(c.title) + '"></label><label class="IdeaPanel_field">Idea<textarea class="IdeaPanel_control" rows="5">' + esc(c.text) + "</textarea></label>" + picker("card") +
    '<div class="IdeaPanel_actions">' + btn("Save", { full: true, id: "save-card", act: "card-save", disabled: sameIds(p.ids, c.waits) }) + "</div></div>");
  return cardFrame(c, "ideas", null, line, '<div class="PCard_columns" data-layout="even">' + laneBar(btn("Start", { variant: "primary", icon: "laneActions.start", id: "start", disabled: !!why }), why || "", "start-reason") + chat + '<div class="PCard_work">' + work + "</div></div>");
}

function startedPage() {
  var c = card(SUBJECT);
  return cardFrame(c, "refine", "working", c.waits.length ? waitsBand(c, "Waited for") : "", '<div class="PCard_columns" data-layout="even">' +
    laneBar(btn("Good", { icon: "laneActions.good", disabled: true }) + btn("Stop", { icon: "laneActions.stop" }), "Wait for the product owner to finish") +
    panel("Product owner", '<div class="PCard_stack">' + bubble("Product owner", "I'm reading the specs of the three cards this idea waited for, and your Try it feedback on them.") + "</div>", "PCard_chatArea") +
    '<div class="PCard_work">' + panel("Brief", '<p class="mock-stand-in">New here is only the “Waited for” line under the lanes.</p>') + "</div></div>");
}

function waitedPage() {
  var c = card("kit-ground"), all = waiters(c.id), more = chainOf(c.id).length - all.length;
  var line = '<div class="Waits_band">' + icon("badges.waits-for", "sm", "WaitsForLine_icon") + "<span>Waiting for this card</span>" +
    all.map(function (id) { return '<span class="Waits_bandItem"><span>' + cardName(id, c.project) + "</span></span>"; }).join("") + (more ? "<span>" + more + " more after them</span>" : "") + "</div>";
  return cardFrame(c, "build", "working", line, '<div class="PCard_columns" data-layout="side">' +
    laneBar(btn("Stop", { icon: "laneActions.stop" }) + btn("Pause", { icon: "laneActions.pause" })) +
    panel("Developer", '<div class="PCard_stack">' + bubble("Developer", "The four screens paint their own ground now. Next are the seven small fixes.") + "</div>", "PCard_chatPanel") +
    '<div class="PCard_work">' + panel("Checklist", '<p class="mock-stand-in">New here are the “Waiting for this card” line under the lanes, and the Delete question: press ☰ after the title, then Delete card.</p>') + "</div></div>",
    deleting ? deleteQuestion(c) : "");
}

// ---- Home ------------------------------------------------------------------------------------------------------------

function entry(c, o) {
  var act = o.act ? ' data-act="' + o.act + '"' : "";
  return '<article class="ForYouEntry_entry" data-state="needs-you" data-open="' + !!o.open + '"><button type="button" class="ForYouEntry_toggle" aria-expanded="' + !!o.open + '"' + act + ' aria-label="Details"></button>' +
    '<div class="ForYouEntry_head"' + act + '><span class="ForYouEntry_title">' + (c.lane === "ideas" ? '<span class="ForYouEntry_stateIcon">' + icon("badges.needs-you", "md") + "</span>" : "") + c.project + ' · <a class="ForYouEntry_titleLink" href="' + cardHref(c.id) + '">' + esc(c.title) + '</a></span><span class="ForYouEntry_ago">' + o.ago + '</span><div class="ForYouEntry_where">' +
    (c.lane === "ideas" ? "" : track(c.lane, { compact: true, state: "needs-you" })) + '<span class="Badge_badge ForYouEntry_tag" data-tone="needs-you">' + o.tag + "</span></div>" +
    (o.open ? "" : '<p class="ForYouEntry_line">' + o.text + '</p><div class="ForYouEntry_main">' + btn(o.main, { variant: "primary", icon: o.mainIcon }) + "</div>") + "</div>" +
    (o.open ? '<div class="ForYouEntry_body"><p class="ForYouEntry_text">' + o.text + '</p><section class="ForYouEntry_whatYouGet"><h3 class="ForYouEntry_whatYouGetLabel">The idea</h3><p class="ForYouEntry_ideaText">' + esc(c.text) + '</p></section><div class="ForYouEntry_actions">' + btn("Start", { variant: "primary", icon: "laneActions.start" }) + '<a class="Button_button" data-compact="true" href="#card">Open the card</a></div></div>' : "") + "</article>";
}

function homePage() {
  var groups = ["clau-appkit", "clauday", "claudoes", "claurity"];
  var total = groups.reduce(function (n, id) { return n + inProject(id, going).length; }, 0);
  var column = '<aside class="InProgressColumn_column"><div class="InProgressColumn_heading"><h2 class="InProgressColumn_title">In progress</h2><span class="InProgressColumn_count">' + total + "</span></div>" +
    groups.map(function (id) {
      var busy = inProject(id, going), ideas = inProject(id, function (l) { return l === "ideas"; }).length;
      return '<div class="InProgressColumn_project"><div class="HomeProjectHeading_heading"><div class="HomeProjectHeading_title">' + mark(project(id), "lg") + '<h3 class="HomeProjectHeading_name">' + id + '</h3></div><div class="HomeProjectHeading_actions">' + btn("Chat", { size: "sm", icon: "navigation.chat" }) + btn('<span>Ideas<span class="HomeProjectHeading_count">' + ideas + "</span></span>", { size: "sm", icon: "navigation.ideas" }) + btn(icon("controls.fold", "md"), { size: "sm", cls: "HomeProjectHeading_fold" }) + "</div></div>" +
        (busy.length ? '<ul class="InProgressColumn_tiles">' + busy.map(function (c) {
          return '<li><a class="MiniTile_tile" href="' + cardHref(c.id) + '" data-state="' + c.state + '"><span class="MiniTile_head"><span class="MiniTile_title">' + esc(c.title) + '</span></span><span class="MiniTile_meta"><span class="MiniTile_lane">' + laneName(c.lane) + "</span>" + track(c.lane, { compact: true, state: c.state }) + "</span></a></li>";
        }).join("") + "</ul>" : '<p class="InProgressColumn_none">Nothing in progress.</p>') + "</div>";
    }).join("") + "</aside>";
  var list = entry(card("day-capacities"), { ago: "42m", tag: "Refine · your turn", text: "Brief ready. Say Good, or reply to the product owner.", main: "Good · on to Mockup", mainIcon: "laneActions.good" });
  var c = card(SUBJECT), n = c.waits.length;
  if (n > 0 && startReason(c.waits, c.project) === null) {
    list += entry(c, {
      open: homeOpen, act: "home-toggle", ago: "2m", tag: "Ideas · ready", main: "Start", mainIcon: "laneActions.start",
      text: (n === 1 ? "“" + esc(card(c.waits[0]).title) + "” is" : "All " + n + " cards it waited for are") + " on main. Start it when you're ready."
    });
  }
  return header() + '<main class="PForYou_main">' + column + '<div class="PForYou_list">' + list + "</div></main>";
}
