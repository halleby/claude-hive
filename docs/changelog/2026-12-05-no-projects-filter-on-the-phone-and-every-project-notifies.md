# No Projects filter on the phone, and every project notifies

A phone's ☰ no longer has "Projects shown": Home and the Board show every project at phone width. Settings has no
"Projects" panel, on the desktop or the phone, and every project sends notifications to the desktop and to each phone.
The desktop's header Projects filter is unchanged.

## Detail
- **The owner decided both,** in the session. The per-project switches were two more places to get wrong, and a
  filter you can't see on a small screen hides cards with no cue.
- **Stored switches are kept but unread.** `Project.notify`, `phones.notify.projects` and the PATCH fields
  (`PATCH /api/projects/:id` `notify`, `PATCH /api/phone` `notify.projects`) still accept and store values. No schema
  change, no data loss. `Notifier.deliver` no longer reads `getProject().notify`, and `phoneAllows` checks only
  `enabled` and the kind. A project switched off earlier therefore notifies again.
- **A leftover phone filter** in `hive.projectFilter` is ignored at phone width: `ProjectFilterProvider` gives
  `isShown` true for every project when `usePhoneWidth()` is true. Storage is not cleared, so a filter set on the
  desktop at the same origin takes effect again at desktop width.
- **Removed:** `PhoneProjects` and its styles in `HeaderMenu`, both Projects panels, `api.setProjectNotify`
  (no caller left).
