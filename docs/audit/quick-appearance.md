# Quick app appearance (register §15.02–04)

Light, Dark, and System are independent of the Theme Studio palette. Older preference files keep their selected palette. Switching appearance, adapting to the device or relaunching does not rewrite the active theme, saved themes, or Native Liquid Glass preference.

The shell and the native dock resolve colour from the same effective presentation. The dock still uses its existing privacy, accessibility, platform and fallback conditions. System updates on a live OS colour scheme change.

Evidence: `src/lib/theme/appearance-mode.test.ts:1` covers CSS variants, text/dock contrast and the live System listener; `src/lib/app-data/preferences.svelte.test.ts:1` covers the red-to-green migration, persistence and preservation of custom palettes. `src/lib/platform/native-glass-dock.test.ts:1` checks the native bridge payload. `e2e/theme-studio.spec.ts:76` verifies quick mode switching, System change, relaunch and restoring the selected theme in Chromium with iOS presentation.

Still needs physical iPhone verification: follow an iOS Light/Dark transition in System with native glass enabled, confirm both dock and screen switch, and repeat with a PIN configured to confirm the existing web fallback.
