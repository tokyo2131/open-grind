# Completing Nightgilt's own frontend: measured roadmap (register §21)

Baseline at pass 3 (from `inherited-components.md`): **34 of 793** component/route source files changed by
Nightgilt since the 12024 snapshot; **23 of 33** areas fully inherited. "Complete" means every area the user sees on
iPhone is Nightgilt-owned: built on Nightgilt tokens, laid out for iOS, logic outside the component, and tested.

Order (user-visible first, four tabs only: Browse, Activity, Inbox, You):
1. **Inbox / chat** (`src/routes/(protected)/chat`): biggest logic-in-component debt (`logic-in-presentation.md`) and
   the one functional gap against upstream (re-send failed message, `upstream-release-comparison.md`).
2. **Browse** (`src/routes/(protected)/(navbar)/(root)`, `src/lib/components/profile-list`, `filters`).
3. **Profile** (`src/routes/(protected)/(navbar)/profile`, `src/lib/components/profile`, `album`, `media-sheet`).
4. **Activity** (`src/routes/(protected)/(navbar)/interest`).
5. **You / settings**: already the most converted (iOS grouped list); finish the subpages.
6. **Primitives** (`src/lib/components/ui`): replace shadcn pieces only as each screen above needs it.

Measure progress by re-running `bun scripts/audit-component-inventory.ts` and lowering the baselines in the
`charter` tests (`frontend-independence.md`). Visual parity is checked on iPhone against
`docs/design/nightgilt-iphone-reference.md`.
