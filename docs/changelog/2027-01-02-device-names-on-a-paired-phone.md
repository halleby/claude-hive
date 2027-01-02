# Device names on a paired phone

The Computer page on a paired phone lists each device on adb by name, "Pixel 9 Pro · Wireless", as the desktop does,
where it read "2 phones". Any paired phone sees the names. A serial number still never leaves the desktop: a device that
gives no name reads "Phone · USB".

## Detail
- **This relaxes a rule, by the owner's choice:** `2026-12-25-phone-menu-tiles-and-the-computers-load` kept both the
  model and the serial from a phone. Now only the serial is kept.
- **The server leaves the serial out,** in `adbNamed` (`packages/shared/src/adb.ts`), which `GET /api/machine` answers
  with as `devices`. `/api/adb` still answers every phone 403, since its `AdbStatus` carries serials, and the event
  stream's `adb.updated` still has no body.
- **A serial with a space is read whole,** in `parseDeviceLines` (`packages/backend/src/adb/parse.ts`). Split at the first space,
  its second piece became the device's state, which a phone sees. The state is now the first of adb's own state words; a
  line with none of them still takes its second word.
- On the desktop a device with no name still shows its serial, which tells two boards apart.
- The phone's ☰ keeps its icons alone: their names are a tooltip, and a phone has no pointer.
