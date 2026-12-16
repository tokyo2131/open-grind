# Nightgilt private relay

TestFlight target: team 7ZC5GS4A6N, topic dev.estopia.free-grind.v7ZC5GS4A6N, production APNs. This directory is deployment preparation, not a live service.

Upstream: https://git.opengrind.org/open-grind/fcm-relay, pinned to v2.0.1 (MIT). Build on the authorised Linux host using Go 1.27.4:
```sh
GOTOOLCHAIN=go1.27.4 CGO_ENABLED=0 GOBIN="$PWD/bin" go install -trimpath git.opengrind.org/open-grind/fcm-relay/v2@v2.0.1
```
Verify the upstream source/version and go module checksum before installing. No new host or paid resource is provisioned by this repository.

After explicit deployment approval: install the built binary as /usr/local/bin/nightgilt-fcm-relay, relay.py as /opt/nightgilt-push/relay.py, and the service under /etc/systemd/system/. Put the completed metadata-only relay.env in /etc/nightgilt-push/ (root-owned), and provision the authorised APNs key via protected host secret storage at /etc/nightgilt-push/apns.p8 (root-owned, 0600). Do not paste the key into chat, GitHub variables or logs. Use Apple Developer > Certificates, Identifiers & Profiles > Keys to confirm the APNs key is authorised for the production topic. An App Store Connect upload key is not an APNs key.

Use a dedicated HTTPS origin with an operator-owned privacy policy. Proxy to 127.0.0.1:8080 without access logging, and restrict enrollment to authorised installations before any public release. This stock relay processes plaintext before encrypting it, and does not authenticate enrollment by Nightgilt account. Do not expose a general-purpose public service. Preserve the persistent state directory and relay.key; back it up encrypted, with restricted access. Do not rotate it during diagnosis.

Obtain both public pins over an independently trusted administrative channel from the local relay; do not accept unknown keys from a public URL. Set NIGHTGILT_PUSH_URL, NIGHTGILT_PUSH_RELAY_KEY and NIGHTGILT_PUSH_VAPID_KEY as build variables. Run relay.py verify against the HTTPS origin with those pins in the environment. This checks configuration and identity, not APNs acceptance. Run the unit tests with `python3 -m unittest discover -s deploy/nightgilt-push`.

Only after an authorised, explicitly designated test device is available: verify signed aps-environment and app group, request permission, register the APNs token, enable relay with consent, confirm the encrypted proof, verify backend registration and observe one harmless test notification on the device. Do not log tokens or message content. Record environment, build, timestamp, correlation ID and redacted APNs result separately from observed presentation.

Rollback: stop the new service and remove its HTTPS route after authorisation. Retain protected state for rollback and cleanup; revoke credentials only on authorised operator instruction. For a leaked key, stop using it and rotate via the Apple account.
