# A card's Try it copy of the hive keeps its data where git doesn't see it

A claude-hive card that runs the hive itself in Try it starts it with `HIVE_DB="$PWD/.hive-card/hive.db"`, so that copy's
database and its web-push key pair live in `.hive-card/` in the card's worktree. The folder is now in `.gitignore`
(f926dff): Land on main no longer lists it as uncommitted work, and the private key can't be committed by accident.

## Detail
- Found when "Usage history on the Usage page" stopped at Land on main with `?? .hive-card/`; Discard them and land
  removed the folder then. Cards whose worktree predates f926dff still show it until Build brings in main.
- The folder name comes from the setup session's start command, not from hive code; another setup could pick another
  name.
