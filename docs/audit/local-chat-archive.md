# On-device chat search: local storage checkpoint

The native iPhone storage is compiled and its account observer is installed.
Protected native consent and single-conversation snapshot commands exist.
The iPhone conversation header includes an opt-in Saved texts control.
Existing Inbox search remains unchanged. Saved search is intentionally
online-verified and is not a full offline or provider-wide history search.

The archive keeps bounded confirmed text records and identifiers. It does
not retain media, pending sends, credentials or provider history the app
has never received. It uses the existing authenticated encryption with a
separate versioned account context, and existing atomic private file writes.
Wrong-account or wrong-key reads, writes and clears fail instead of silently
opening, replacing or deleting another archive.

## Remaining before enabling

- Wire user-facing opt-in and archive read/write/search to the verified native
  session, lock gate and current consent. Do not accept an account ID from
  the webview. Recheck account, lock and consent before returning async results.
- Surface a failed opt-out/sign-out purge and retry it when protected storage
  is available. A content-free marker now keeps the archive inaccessible
  across restart until a purge succeeds. Account deletion needs the same
  lifecycle handling before release.
- Capture only confirmed eligible text; process unsend, deletion, blocking
  and hidden chat changes before offering results. Don't repopulate a
  deleted entry from an obsolete message page. Keep media and expiring
  content out of the archive.
- Default off; describe the on-device limit and scope in the settings and
  search UI. Test enabling, restart, account switching, app lock, deletion
  and recovery with synthetic data on an iPhone before calling it usable.

Verification: the scope regression reproduced an unauthenticated file clear
and passed after clear began authenticating the archive. All 123 storage
tests passed, including six archive cases. No real chats were used.

## Native session and consent checkpoint

The iPhone adapter reserves a device-only, unlocked-only Keychain entry.
Creating an opted-in archive requires successful backup exclusion for its
folder before saving consent. The slot is in the iOS reinstall erase list,
not the desktop legacy migration. Binding derives the profile from the native
session; sign-out and observed account replacement retire the old lease.
Opt-out rotates the lease, removes the saved key before deleting the file and
checks that the key is gone. The revocation marker contains no account ID or
message data and is removed only after purge. Synthetic regressions exercise
account mismatch, same-account relogin, opt-out/re-enable and a restart after
a vault read failure during opt-out.

Final validation for this batch: all 129 storage tests passed, including six
session/consent cases. The same source passed the unsigned arm64 iPhone target
compile. No UI, signing, TestFlight or physical iPhone validation was performed.

## Existing in-chat search

This fixes matching and navigation on the loaded thread independently of
the encrypted archive. Removed messages (even when a stale duplicate still
exists), failed or pending sends, non-text and duplicate hits do not appear.
Changing the query starts at its newest result; same-query paging keeps the
current match. Search scrolls without taking the keyboard focus, cancels
obsolete jumps and restores focus to the search button on close. Quote jumps
retain their existing focus behaviour. Five focused regressions failed on
the old code; all 34 focused tests passed after the fix.
The iPhone-sized Chromium test typed the full query without losing the field,
and confirmed Escape returned focus without leaving the chat. Type-check and
changed-file lint passed. This is not encrypted-history or physical-device proof.

## Native consent access checkpoint

The two iOS commands only read or change local archive consent. They do not
return, accept or capture message contents. The main window, active UIKit
foreground epoch, current native authenticated account and readable app-lock
state are required. A protected account uses an in-process proof from a real
PIN or biometric verification; account transitions, PIN policy edits and
backgrounding invalidate it. A superseded proof cannot unlock a new scope. An
interrupted first-time opt-in is revoked. Regular PIN and Face ID result
handling remains unchanged; if UIKit is not active when biometrics finish, no
archive authorization is granted. This timing still needs hardware validation.

All 133 storage tests passed, including four new access cases. All 17 native
app-lock unit tests passed. The unsigned arm64 iPhone compile passed. No
physical iPhone validation or TestFlight upload was performed.

## Single-conversation transport checkpoint

Native issue/read/replace/close commands are present on iPhone only. A ticket
binds a canonical direct conversation involving the authenticated profile
to the current native account, app lock and foreground scopes. The ticket
does not authorize anything by itself, and real consent is checked again
each time. Opening another conversation supersedes the old ticket. Earlier
or repeated write revisions are rejected. A read is dropped if the native
snapshot, ticket, consent, app lock or foreground changes before delivery.

The backend replaces the saved snapshot for that conversation only; it
does not claim to sync all provider history. It removes stale copies of
unsent messages, keeps confirmed plain text only, caps the snapshot, and
can purge a hidden conversation when it is marked nonvisible by the app.
The UI must still supply the current visibility decision and send a purge
on hide/delete, including for threads not open. It must ignore late native
responses after account or conversation changes. No live chats were used.

Three new transport regressions failed on the missing transport and passed
with the implementation. All 136 storage tests and the unsigned arm64 iPhone
compile passed. No UI, real data, physical iPhone or TestFlight was exercised.

## User-facing saved texts

The iPhone conversation header now opens a separate Saved texts dialog.
Consent is explicitly off until enabled. Saving requires another deliberate
action and stores only recent loaded plain texts confirmed again by the
provider response. Search compares the encrypted snapshot against current
confirmed text, ID and timestamp; it does not display text supplied solely
by the archive. The user can cancel erasure or confirm turn-off and erase.

The panel closes on navigation, account reset, loss of app-lock eligibility,
or backgrounding. A regression reproduced a late reply escaping when the
scope changed during ticket close; the caller now checks the scope again
after close. Hidden threads suppress the panel, and confirmed local hide
and provider delete events request a best-effort native purge. An unavailable
or locked purge does not make stale records searchable: provider confirmation
and a current visible thread are still required. No background capture is
enabled. Broader or offline history remains open.

Validation: 138 affected unit tests passed with isolated Node localStorage.
Two iPhone-sized Chromium scenarios passed: explicit opt-in, save, reload,
verified search, cancel and erase; and absence of saved-text controls for a
hidden chat. The production build, release-bundle scan and locale gate passed.
No physical iPhone test, real account, signing, or upload was performed.

## Older loaded text revalidation

The Saved texts dialog used to compare all loaded texts against one fresh
provider page, silently omitting older loaded messages from saves and matches.
Save now documents that it replaces the current chat snapshot with up to 200
loaded confirmed texts. Explicit Save or Find first checks the current chat
and peer, then rechecks only candidate IDs missing from the first fresh page
using the existing batch lookup (50 IDs per request). Find only sends IDs
already saved and matching locally loaded texts; deleted, changed, unknown and
unloaded messages are not exposed. No extra history pages are loaded, and
cancelling or losing the current scope stops further batches. An older
saved text must be loaded again in the chat before Saved texts can show it
after reopening. Offline and account-wide search remain unimplemented.

The Saved texts dialog also offers **Load earlier messages** after opt-in.
Each press uses the same current-chat pager and reading-position preservation
as scrolling. A successful page is announced, but does not save any new text.
A compact fixture saved a fabricated page, reloaded, loaded that history
again using the control and found the existing saved text without writing the
archive again. This is synthetic persistence evidence, not real-device proof.
