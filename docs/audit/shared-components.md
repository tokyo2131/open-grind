# Audit: shared component architecture (register §21)

## Current layers
| Layer | Location | Count | Notes |
| --- | --- | ---: | --- |
| Primitives | `src/lib/components/ui/` | 38 folders | shadcn-svelte/bits-ui, inherited |
| App-wide shared | `src/lib/components/shared/` | ~45 components | mixed: Nightgilt dock/glass work sits next to inherited media components |
| Feature groups | `src/lib/components/{album,app-lock,filters,media-sheet,…}` | 16 folders | one folder per feature |
| Screen-local | `src/routes/**` | most `.svelte` files | used only inside their own route area |

## Enforced this pass
`scripts/lib/component-layering.test.ts` locks in the rule the tree already follows (0 violations today):
`src/lib` never imports a `.svelte` from `src/routes`, and no route area (e.g. `chat`, `(navbar)/settings`)
imports another area's components. A component two areas need must move to `src/lib/components`.
`scripts/lib/unused-shared-components.test.ts` (from the redundant-components row) keeps `shared/` free of dead entries.

## Inconsistencies found (not changed in this row)
1. **Three stack navigators** with the same scrim and push/pop pattern:
   `src/lib/components/navigation/stack/ScreenStack.svelte:141` (145 lines),
   `src/routes/(protected)/(navbar)/settings/page-stack/PageStack.svelte:90` (94),
   `src/routes/(protected)/chat/live-stack/LiveStack.svelte:118` (142). Only ScreenStack has its own tests.
   Converging them is a navigation change that touches iOS back-gesture behaviour; do it as its own reviewed change.
2. `shared/` mixes chrome (NavBar, dock, ScrollToTop) with media (MediaImage, VideoPlayer). Split into
   `components/chrome` and `components/media` after this pass merges; siblings are editing NavBar now.
