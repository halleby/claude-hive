// The mockup's test data: the board's projects in Home's order, and the cards an idea can wait for.
var PROJECTS = [
  { id: "claude-hive", color: "orange", icon: "bee", path: "~/ClaudeCode/claude-hive" },
  { id: "clau-appkit", color: "sky", icon: "layers", path: "~/ClaudeCode/clau-apps/clau-appkit" },
  { id: "clauday", color: "blue", icon: "smile", path: "~/ClaudeCode/clau-apps/clauday" },
  { id: "claudoes", color: "blue", icon: "list-checks", path: "~/ClaudeCode/clau-apps/claudoes" },
  { id: "clauffee", color: "blue", icon: "coffee", path: "~/ClaudeCode/clau-apps/clauffee" },
  { id: "claufocus", color: "blue", icon: "timer", path: "~/ClaudeCode/clau-apps/claufocus" },
  { id: "claulift", color: "blue", icon: "dumbbell", path: "~/ClaudeCode/clau-apps/claulift" },
  { id: "claumove", color: "blue", icon: "person-standing", path: "~/ClaudeCode/clau-apps/claumove" },
  { id: "claupacity", color: "blue", icon: "inbox", path: "~/ClaudeCode/clau-apps/claupacity" },
  { id: "claurity", color: "blue", icon: "compass", path: "~/ClaudeCode/clau-apps/claurity" },
  { id: "claushift", color: "blue", icon: "plane", path: "~/ClaudeCode/clau-apps/claushift" },
  { id: "claustats", color: "blue", icon: "music", path: "~/ClaudeCode/clau-apps/claustats" },
  { id: "clausubs", color: "blue", icon: "credit-card", path: "~/ClaudeCode/clau-apps/clausubs" }
];

var LANES = [
  ["ideas", "Ideas"], ["refine", "Refine"], ["mockup", "Mockup"], ["spec", "Spec"], ["plan", "Plan"],
  ["build", "Build"], ["check", "Check"], ["tryit", "Try it"], ["ship", "Ship"], ["done", "Done"]
];

// `waits` holds card ids. A card in Done is on main.
var CARDS = [
  { id: "hive", project: "claude-hive", lane: "mockup", title: "Ideas that wait for several cards, across projects", waits: [] },

  { id: "kit-parts", project: "clau-appkit", lane: "done", title: "New kit parts that apps are waiting for", waits: [] },
  { id: "kit-ground", project: "clau-appkit", lane: "build", title: "Screens paint their own ground, and seven small fixes", waits: [], state: "working" },
  { id: "kit-backup", project: "clau-appkit", lane: "build", title: "2. One backup file and one About block for every app", waits: [], state: "working" },
  { id: "kit-clean", project: "clau-appkit", lane: "ideas", title: "13. Kit clean-up: a covered button, a label check and the old spinners", waits: ["kit-ground"] },

  { id: "day-capacities", project: "clauday", lane: "refine", title: "Clauday sends each day to Capacities with its photos", waits: [], state: "needs-you" },
  { id: "day-final", project: "clauday", lane: "ideas", title: "6. Clauday replaces Daylio: last polish, the release and the parallel weeks", waits: ["day-capacities", "kit-ground"] },

  { id: "do-history", project: "claudoes", lane: "build", title: "Todoist history on the owner's account, checked against the export", waits: [], state: "working" },
  { id: "do-final", project: "claudoes", lane: "ideas", title: "14. Claudoes finished: Quick Find, place reminders, the real Ramble and the move-over", waits: ["do-history"] },

  { id: "coffee", project: "clauffee", lane: "ideas", title: "12. Clauffee finished: the owed fixes, a real brew and a fresh release", waits: ["kit-ground"] },
  { id: "focus", project: "claufocus", lane: "ideas", title: "16. Claufocus finished: export and import, Quiet while holding, the walks and the release", waits: ["kit-backup"] },

  { id: "lift-real", project: "claulift", lane: "ideas", title: "15. Claulift polished and installed for real", waits: ["kit-ground"] },
  { id: "lift-tells", project: "claulift", lane: "ideas", title: "24. Claulift tells Claumove when you lift", waits: ["lift-real", "kit-parts"] },

  { id: "move-first", project: "claumove", lane: "ideas", title: "17. Claumove's first release: backup, the full library, the first run, heard with you", waits: ["kit-backup"] },

  { id: "pacity-undo", project: "claupacity", lane: "ideas", title: "18. Claupacity's History can undo a send, walked with real keys", waits: [] },

  {
    id: "rity-live", project: "claurity", lane: "ideas", title: "8. Claurity goes live: last fixes, the release, keys and the first sync",
    waits: ["rity-days", "kit-ground", "kit-parts"], chat: "What is left before Claurity goes live?",
    text: "A week opened from a finished month's review may show the month again, and a body arrives behind its header. Fix both first. Then build the release, type the keys and run the first sync with the days Clauday serves."
  },
  {
    id: "rity-days", project: "claurity", lane: "ideas", title: "4. Claurity takes its days from Clauday, not from Daylio exports", waits: [],
    text: "Read Clauday's days, entries and activities through the contract it already serves. Keep the imported history, and show how fresh the days are."
  },
  {
    id: "rity-wheel", project: "claurity", lane: "ideas", title: "5. Life wheel in the yearly review", waits: ["kit-backup"],
    text: "Show the life wheel in the yearly review, with last year's wheel behind it. The wheel goes into the one backup file the kit brings."
  },

  { id: "shift-sun", project: "claushift", lane: "ideas", title: "19. Claushift's plans follow the sun, your age and late flights", waits: [] },
  { id: "stats-gaps", project: "claustats", lane: "ideas", title: "9. Claustats' last gaps: counting rules, full albums and a steady History", waits: [] },
  { id: "subs", project: "clausubs", lane: "ideas", title: "7. Clausubs goes to release beside Clauday and Claurity", waits: ["day-final", "rity-live"] }
];

// New idea opens on this, so its picker is one press away.
var NEW_IDEA = {
  project: "claumove",
  title: "25. Claumove plans around your lifting (M5)",
  text: "Plan the warm-up from your next workout, and cool down after a session. It reads the kit's lifting contract and the sessions Claulift sends."
};
