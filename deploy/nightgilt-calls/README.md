# Local Nightgilt call relay

This loopback-only service is a working development transport for separate,
invite-only Nightgilt call rooms. It is not enabled in the signed app and is
not a deployment for production traffic. Do not publish the loopback
development service or add the operator key to a client bundle.

A local operator with a randomly generated 32-byte key can reserve a room.
Each participant receives a different short-lived, single-use invitation.
The relay forwards offers and answers only between that room's participants.
It discards pending offers on expiry, bounds the number of rooms and stops
active rooms after the configured call lifetime. It never records media.

Run `bun scripts/calling/local-room-smoke.ts` from the repository root.
It starts a temporary loopback listener, uses synthetic invitations and
closes the listener after the checks.

For a full local app-level WebRTC exercise, run
`bun x playwright test --config scripts/calling/playwright.loopback.config.ts`.
The fixture uses separate browser processes and generated microphone audio.
The two development clients reached Connected and received live synthetic
audio tracks, and hanging up on one ended the other. This verifies one
machine’s loopback only, not native iOS, remote phones, TURN or incoming
background calls.

Production work still needed: private deployment and TLS, signed in-app
invitation provisioning and revocation, authenticated TURN for blocked
direct connections, and PushKit/CallKit and a two-device test on separate
networks. Exposing the service or using an external host is a separate
deployment decision.
