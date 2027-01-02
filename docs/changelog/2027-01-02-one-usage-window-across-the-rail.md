# One usage window takes the rail's whole width

In the rail's foot, session or week now goes across the whole foot when the read has only one of them. The owner's
read had Week and Fable but no session window, so Week stood in the left half with nothing beside it, and its bar
looked like it didn't follow the rail's width. With both, each still takes its half.

## Detail
- **Why the session window was missing isn't known.** The hive's reads on 2027-01-02 had none, also while sessions
  ran on this computer. The hive shows a window only when Claude Code's answer has it.
- `UsageMeter` marks the window with `data-across`, which also gives Fable's line its full width. It replaces the
  stylesheet's rule on Fable's name.
- Fable's week keeps no bar here, as `2026-12-01-fable-in-the-usage-meter` settled.
- `npm run look` seeds both windows, so its pictures never show this case. It was looked at with a read of Week and
  Fable put in the place of `/api/usage`'s answer, at 14, 17 and 26rem.
