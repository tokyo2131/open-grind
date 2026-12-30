import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";
import { seedPreferences } from "./support/app-data";

const MARKER = "data-native-painted";

test.use({ viewport: { width: 390, height: 844 } });

test("opening Inbox keeps the native dock painted after the tab layout remounts", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			onboardingComplete: true,
			appearance: { preset: "nightgilt", nativeGlass: true },
		},
	});
	await page.addInitScript(() => {
		const state = window as unknown as {
			__TAURI_INTERNALS__: {
				invoke: (
					command: string,
					args?: unknown,
					opts?: unknown,
				) => Promise<unknown>;
			};
		};
		const native = state.__TAURI_INTERNALS__;
		const invoke = native.invoke.bind(native);
		native.invoke = async (command, args, opts) => {
			if (command === "app_lock_status")
				return {
					enabled: false,
					biometrics: false,
					biometricsAvailable: false,
				};
			if (command === "set_native_glass_dock") {
				const payload = (args as { payload?: { paintToken?: string } })
					.payload;
				return Boolean(payload?.paintToken);
			}
			return invoke(command, args, opts);
		};
	});

	await openGrid(page);
	const browseDock = page.locator('[data-slot="navbar-dock"].reference-tabs');
	await expect(browseDock).toHaveAttribute(MARKER, /.+/);

	await page.getByRole("link", { name: "Inbox", exact: true }).click();
	await expect(page).toHaveURL(/\/chat$/);
	const inboxDock = page.locator('[data-slot="navbar-dock"].reference-tabs');
	await expect(inboxDock).toHaveAttribute(MARKER, /.+/);
	await expect(inboxDock).toHaveCSS("opacity", "0");
	await expect(
		inboxDock.getByRole("link", { name: "Inbox", exact: true }),
	).toHaveAttribute("aria-current", "page");
});
