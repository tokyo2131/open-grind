# Audit: redundant inherited components (register §21)

Scope: things Nightgilt inherited from Open Grind that do nothing for an iOS-first fork, or point at
upstream infrastructure. Line numbers are checked by `scripts/lib/audit-refs.test.ts`.

| # | What | Where | Verdict | Action |
| - | --- | --- | --- | --- |
| 1 | Upstream app self-updater (Android/desktop) | `src-tauri/src/api/update/client.rs:8`, `src-tauri/src/api/update/verify.rs:11`, plugin loaded at `src-tauri/src/lib.rs:273` | Redundant and unsafe for a fork: it would replace Nightgilt with upstream Open Grind. Not compiled on iOS. | **Fixed** in e040824: off by default (`src/lib/updates/upstream-updater.ts:12`, Cargo feature `upstream-updater`). See `updater.md`. |
| 2 | `ReferenceHeading.svelte` | was `src/lib/components/shared/ReferenceHeading.svelte` (20 lines) | Imported nowhere in `src/`. | **Removed** this pass. `scripts/lib/unused-shared-components.test.ts` now fails if any shared `.svelte` component is left unimported. |
| 3 | Upstream package identity | `package.json:2` (`"name": "open-grind"`) | Cosmetic; the name is not shipped to users. Renaming touches lockfiles, Nix (`flake.nix`) and CI cache keys other agents rely on. | Left. Rename in one dedicated change after this pass's branches merge. |
| 4 | Desktop command palette (Cmd-K) | `src/routes/(protected)/+layout.svelte:4`, trigger `src/routes/(protected)/(navbar)/(root)/top-bar/TopBar.svelte:53`, `src/lib/components/command-center/CommandCenterTrigger.svelte:36` | Desktop-only UI; inert on iPhone. | Left: desktop builds still ship from this tree and the brief forbids feature removals. |
| 5 | Resizable chat split pane | `src/routes/(protected)/chat/+layout@(protected).svelte:156` | Wide-screen layout; unused at iPhone widths. | Left (iPad/desktop still use it). |
| 6 | `app.opengrind.org` in OAuth target list | `src-tauri/src/api/oauth.rs:496` | Test data inside the sign-in window's refused-target list. | Left on purpose: sign-in code is out of scope for Nightgilt changes. |

Single-use `ui/` primitives (`carousel`, `combobox`, `input-group`, `kbd`, `progress`, `resizable`, `tooltip`)
each still have one live caller, so none is redundant.
