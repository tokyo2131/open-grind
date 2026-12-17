# Audit: frontend/backend boundary (register §21)

Rule: presentation code (`.svelte` files and `src/routes/**/*.ts` modules) reaches the native backend only
through `src/lib` (`platform/`, `api/`, `push/`, `updates/`…), never by importing `@tauri-apps/*` itself.
Enforced by `scripts/lib/frontend-boundaries.test.ts`: any new direct import fails, and the baseline in
`scripts/lib/frontend-boundaries.ts` must only shrink.

## Fixed this pass
- Clipboard: `src/lib/platform/clipboard.ts:4` (`copyText`, tested in `src/lib/platform/clipboard.test.ts`) now
  serves the profile menu's Copy ID and the command-centre geohash copy. Both files dropped off the baseline.

## Remaining direct imports (baseline, 5)
| File | Import | Suggested home |
| --- | --- | --- |
| `src/lib/components/feedback/AccountStatusAlert.svelte:2` | `listen` (event) | a typed `onAccountStatus()` in `src/lib/api` |
| `src/lib/components/feedback/SessionErrorAlert.svelte:2` | `listen` (event) | same pattern, `onSessionError()` |
| `src/routes/(protected)/(navbar)/settings/(me)/+page.svelte:2` | `getVersion` | `src/lib/platform/app-menu.ts` already imports it |
| `src/routes/(protected)/(navbar)/settings/(subpage)/app/notifications/private-push-test.ts:1` | `invoke` | `src/lib/push/` |
| `src/routes/+layout.svelte:2` | `isTauri` | `src/lib/platform/os.ts` |

These were left because each needs its own test update (the two alerts and the settings root are covered by
existing suites that mock the Tauri module directly), which is better done one per commit than in an audit row.
