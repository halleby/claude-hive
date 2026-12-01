// The mockup's made-up cards, one for each way a card is put in front of you. Nothing here is part of the app.

var KINDS = {
  server: {
    label: "Server",
    project: { name: "flux", color: "orange" },
    title: "Adjustable printer font size",
    worktree: "/Users/you/code/flux/.claude/worktrees/adjustable-printer-font-size-3f9c2a",
    test: "npm test",
    servers: [
      { what: "Frontend", url: "http://localhost:5210" },
      { what: "Backend API", url: "http://localhost:5211" },
    ],
    once: null,
    get: [
      "Each printer has its own label font size, from 8 to 24 pt, set in Printer settings.",
      "The print dialog shows the size it will print at.",
    ],
    verify: [
      "In Printer settings, set the Brother's font size to 18 and print a test label: the text prints at 18 pt.",
      "Open the print dialog with the Brother picked: it says `Font size: 18 pt`.",
      "Type 30 in the font size field: it stops at 24.",
    ],
  },

  phone: {
    label: "Run once: phone",
    project: { name: "trailbook", color: "green" },
    title: "Dark mode for the logbook",
    worktree: "/Users/you/code/trailbook/.claude/worktrees/dark-mode-for-the-logbook-81d2e4",
    test: "./gradlew testDebugUnitTest",
    servers: [],
    once: {
      what: "Install the debug build on the phone",
      command: "./gradlew installDebug && adb shell am start -n app.trailbook/.MainActivity",
      running: {
        line: "Running since 14:02.",
        output: [
          "> Task :app:compileDebugKotlin",
          "> Task :app:assembleDebug",
          "> Task :app:installDebug",
          "Installing APK 'app-debug.apk' on 'Pixel 8 - 15' for :app:debug",
        ],
      },
      done: {
        line: "Done at 14:02. It finished in 41 s.",
        output: [
          "> Task :app:installDebug",
          "Installing APK 'app-debug.apk' on 'Pixel 8 - 15' for :app:debug",
          "Installed on 1 device.",
          "BUILD SUCCESSFUL in 38s",
          "Starting: Intent { cmp=app.trailbook/.MainActivity }",
        ],
      },
      failed: {
        line: "It exited with 1.",
        output: [
          "> Task :app:installDebug FAILED",
          "FAILURE: Build failed with an exception.",
          "* What went wrong:",
          "Execution failed for task ':app:installDebug'.",
          "> com.android.builder.testing.api.DeviceException: No connected devices!",
          "BUILD FAILED in 12s",
        ],
      },
    },
    get: [
      "Trailbook follows the phone's dark theme, on the logbook list and on every entry.",
      "Maps and photos keep their own colours.",
    ],
    verify: [
      "Turn on Dark theme in the phone's Display settings, then open Trailbook: the logbook list is dark, with light text.",
      "Open a logbook entry: its map and photos keep their colours, and the text around them is light.",
      "Turn Dark theme off while Trailbook is open: the app turns light without restarting.",
      "Rotate the phone on an entry: it stays in the theme it was in.",
    ],
  },

  emulator: {
    label: "Run once: emulator",
    project: { name: "nightjar", color: "purple" },
    title: "Save the game to SRAM",
    worktree: "/Users/you/code/nightjar/.claude/worktrees/save-the-game-to-sram-c07b19",
    test: "make test",
    servers: [],
    once: {
      what: "Build the ROM and open it in mGBA",
      command: "make && mgba-qt build/nightjar.gba",
      running: {
        line: "Running since 14:02. It ends when you close mGBA.",
        output: [
          "arm-none-eabi-gcc -c src/save.c -o build/save.o",
          "arm-none-eabi-gcc build/*.o -o build/nightjar.elf",
          "gbafix build/nightjar.gba: ROM fixed!",
          "mGBA 0.10.3: loaded build/nightjar.gba",
        ],
      },
      done: {
        line: "Done at 14:09. It finished in 7 min.",
        output: [
          "gbafix build/nightjar.gba: ROM fixed!",
          "mGBA 0.10.3: loaded build/nightjar.gba",
          "mGBA: saved 32768 bytes to build/nightjar.sav",
        ],
      },
      failed: {
        line: "It exited with 2.",
        output: [
          "arm-none-eabi-gcc -c src/save.c -o build/save.o",
          "src/save.c:48:21: error: 'SRAM_SIZE' undeclared (first use in this function)",
          "make: *** [Makefile:31: build/save.o] Error 1",
        ],
      },
    },
    get: [
      "The game saves to the cartridge's SRAM, in three slots.",
      "Continue on the title screen loads the last save.",
    ],
    verify: [
      "Start a new game, walk to the first inn and save: the menu says `Saved`.",
      "Close mGBA, press Run again, and pick Continue: you start at the inn, with the same gold.",
      "Save in the third slot, then load the first: each slot keeps its own game.",
    ],
  },

  both: {
    label: "Both",
    project: { name: "trailbook", color: "green" },
    title: "Sync the logbook with the server",
    worktree: "/Users/you/code/trailbook/.claude/worktrees/sync-the-logbook-with-the-server-5e1a70",
    test: "./gradlew testDebugUnitTest && npm --prefix server test",
    servers: [{ what: "Sync server", url: "http://localhost:5230" }],
    once: {
      what: "Install the debug build on the phone, pointed at the sync server",
      command: "adb reverse tcp:5230 tcp:5230 && ./gradlew installDebug -PsyncUrl=http://localhost:5230",
      waiting: { line: "Runs once the sync server is up.", output: [] },
      running: {
        line: "Running since 14:02.",
        output: [
          "5230",
          "> Task :app:assembleDebug",
          "> Task :app:installDebug",
          "Installing APK 'app-debug.apk' on 'Pixel 8 - 15' for :app:debug",
        ],
      },
      done: {
        line: "Done at 14:02. It finished in 44 s.",
        output: [
          "5230",
          "> Task :app:installDebug",
          "Installed on 1 device.",
          "BUILD SUCCESSFUL in 41s",
        ],
      },
      failed: {
        line: "It exited with 1.",
        output: ["adb: error: no devices/emulators found"],
      },
    },
    get: [
      "Trailbook sends new logbook entries to the sync server.",
      "Entries made offline are kept on the phone and sent when it's back online.",
    ],
    verify: [
      "Add an entry on the phone and pull to refresh: the sync server's log shows `POST /entries 201`.",
      "Open http://localhost:5230/entries: the new entry is listed.",
      "Turn on airplane mode, add an entry, then turn it off: the entry is sent within a minute.",
    ],
  },

  nothing: {
    label: "Nothing to run",
    project: { name: "dotfiles", color: "slate" },
    title: "Show the git branch in the prompt",
    worktree: "/Users/you/code/dotfiles/.claude/worktrees/show-the-git-branch-in-the-prompt-9a4c33",
    test: "fish tests/prompt.fish",
    servers: [],
    once: null,
    get: [
      "The fish prompt shows the current git branch, with a `*` when there are uncommitted changes.",
    ],
    verify: [
      "Open a new terminal in a git repo: the prompt ends with the branch name in brackets.",
      "`cd` out of the repo: the branch is gone from the prompt.",
      "Change a file in the repo: the branch name gets a `*` after it.",
    ],
  },
};

// A spec with no How to verify bullets: its Outcome is shown as text, as today.
var OUTCOME_ONLY =
  "Labels can be printed larger on any printer that needs it, and the print dialog says which size it uses.\n\n" +
  "Nothing changes for printers nobody has set a size for: they keep printing at 10 pt.";
