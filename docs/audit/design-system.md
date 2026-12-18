# Audit: design system independence (register §21)

## Where Nightgilt's design system lives today
- Base tokens: `src/layout.css:9` (`:root`, 210 custom properties) mapped to Tailwind in `src/layout.css:57`
  (`@theme inline`). The token names (`--primary`, `--card`, `--sidebar-*`, `--chart-*`) are the shadcn-svelte
  set inherited from Open Grind.
- Nightgilt's own layer: `src/lib/theme/palette.ts:12` (`themeTokens`) derives every surface/text token from the
  user's background, accent and glass colours with a 4.5:1 contrast floor (`src/lib/theme/contrast.ts`). This is
  the part that is genuinely Nightgilt's and should become the source of truth.
- Primitives: `src/lib/components/ui/` — 38 shadcn-svelte/bits-ui primitives, all inherited (see
  `inherited-components.md`).

## Enforced this pass
`scripts/lib/colour-literals.test.ts` fails when a `.svelte` file adds a chromatic hex colour instead of a token.
Neutral black/white (shadows, masks) and `var(--token, #fallback)` are allowed. Baseline (3 files):
- `src/lib/components/location-chooser/GeoMap.svelte:290` — map pin SVG built as an HTML string for Leaflet; needs a
  computed-style read of `--primary` to fix.
- `src/routes/auth/password-reset/ForgotPasswordForm.svelte:12`, `src/routes/auth/sign-up/RegisterForm.svelte:12` —
  `#ffba20` warning icon. Left: auth screens are outside Nightgilt's change scope.

## Still to do (not attempted in this row)
1. Rename/trim the inherited token set to Nightgilt names; drop unused `--sidebar-*`/`--chart-*`.
2. Make `palette.ts` emit every token so `layout.css` holds only defaults.
3. Replace shadcn primitives screen by screen with Nightgilt components (tracked by `inherited-components.md`).
