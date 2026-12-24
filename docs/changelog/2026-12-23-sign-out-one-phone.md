# Settings signs out one phone and leaves the others

Each phone in Settings' list has its own **Sign out**. It asks first, then ends that phone's session, its open event
stream and its notifications at once. Until now one lost phone meant signing out every phone.

## Detail
- **It ends the phone's requests under way,** which the guard now counts per phone (`RemoteAccess.holdRequest`), not its
  idle connections: those carry nothing, and their next request is refused.
- **An open pairing code stays,** unlike with Sign out all phones: it may be for the phone that replaces this one.
  Cancel the code, or use Sign out all phones, when someone else may have seen it.
- **The phone's shade** gets the same last status, "Signed out on your desktop".
- **The list says "last seen",** at most a minute old while the phone is in use.
