# The phone's paused time no longer depends on the real clock

`pausedDay` took a `now` and then formatted the time against the real clock. Its test passed on 25 December only, and
failed on main from midnight. It uses the given `now` for both.
