# Theme Studio: undo a saved change (register §15)

Undo restores the palette saved just before the most recent successful change, including a confirmed deletion. Draft cancellation remains separate. Undo history is in memory for the open screen and is cleared on account change or navigation away; it is not persisted.

A queued Undo only writes if the saved palette still matches the last successful write. A changed palette disables Undo. This leaves the current Native Liquid Glass setting, quick appearance mode, and unrelated preferences untouched. A failed storage write leaves the saved theme unchanged and can be retried.

Evidence: `src/routes/(protected)/(navbar)/settings/(subpage)/app/display/AppearanceSetting.svelte.test.ts:1` exercises the real preference queue and the Theme Studio controls with fixture storage. Physical iPhone rendering remains unverified.
