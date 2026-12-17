# §11.26 — Own block and unblock history

Settings → Account Settings → Blocked Users now contains a collapsible **Your block history** section. It shows the device date and time and the profile ID, without loading a profile or retaining its name, photo, location, or messages. The most recent 100 actions are kept in app-local storage under the signed-in account, like the existing last-viewed markers. Signing out clears this history. Nothing is uploaded or synced.

Only block actions confirmed by the existing server list and unblock actions acknowledged by the existing API are recorded. Failed and superseded actions are not listed, and an unblock response that crosses account reset cannot alter the new session. Storage failure cannot fail the underlying account action.

Focused regression tests cover successful block and unblock, rejected and unconfirmed operations, account separation and delayed response on account changes, storage denial, and the entry point rendered from the real Blocked Users settings page. This does not identify who blocked the user, reconstruct historical actions, or show activity from other devices. Real-device storage and VoiceOver remain to be tested.
