# ☰ is grouped by what you go there for, and shows the computer's CPU, RAM and phone

☰ has Restart at the top right beside the version, then Board, Next and Projects as three tiles on a phone, Usage with
its figures, and Settings. Role prompts, Stats and Bin are the first panel of Settings; the bin has a row in ☰ only while
it holds a card. ☰'s foot shows the CPU and RAM of the computer the hive runs on, and the
phone while one is connected over adb. A tap opens **Computer**, with both figures over the last hour.

## Detail
- Picked from three sketches of the phone's ☰: the same items in groups, the groups with headings, and the tiles. The
  desktop's ☰ has the same order, without tiles or Usage, since Board, Next and the meter are in its header.
- The notes under each item are gone, and so is "Signed in to …", which the Usage page's head says.
- **The log is in memory and starts again when the hive restarts.** A sample every 5 s for an hour is 720 rows; keeping
  them in the database would write to it all day for figures nobody reads the day after. The page says when the log
  starts while it is younger than an hour.
- The sampler always runs, unlike upstream's `LoadSampler` (`03171858`), which samples only while a page asks: an hour
  can't be read afterwards. Its CPU arithmetic is upstream's. It starts no process.
- Memory is `os.totalmem()` less `os.freemem()`. On Windows and Linux that leaves out what the system can hand back. On
  macOS it doesn't and would read near 100% all the time, so there RAM is a dash until someone ports `vm_stat`.
- `/api/adb` stays closed to every phone (`adb-phone-in-the-header`), since it holds serials and models. A phone reads
  `GET /api/machine`, which has only words, such as "Phone · USB", and whether that is Wi-Fi or USB.
- ☰ names a phone only while one is connected. An emulator, an unauthorized phone and an adb that doesn't answer show on
  the Computer page alone.
- ☰ and the Computer page read every 5 s while they're on screen, and not through the event stream: a figure that
  changes every 5 s would wake every open page for nothing.
- The bars and lines take the usage meter's colour at every height. Amber and red mean needs you and stopped, and a busy
  computer is neither.
