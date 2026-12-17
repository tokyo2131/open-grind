import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";
import { seedPreferences } from "./support/app-data";

const MARKER = "data-native-painted";

test.use({ viewport: { width: 390, height: 844 } });

test("the iPhone web dock remains usable after a stalled paint and offers native glass after foreground", async ({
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
			__dockPaints: string[];
			__stalledDockToken: string | null;
			__stallDock: () => void;
			__dockForeground: () => void;
			__TAURI_INTERNALS__: {
				invoke: (
					command: string,
					args?: unknown,
					opts?: unknown,
				) => Promise<unknown>;
			};
		};
		state.__dockPaints = [];
		state.__stalledDockToken = null;
		let stallNext = false;
		state.__stallDock = () => {
			stallNext = true;
			window.dispatchEvent(new Event("resize"));
		};
		let visibility: DocumentVisibilityState = "visible";
		Object.defineProperty(document, "visibilityState", {
			get: () => visibility,
		});
		state.__dockForeground = () => {
			for (const next of ["hidden", "visible"] as const) {
				visibility = next;
				document.dispatchEvent(new Event("visibilitychange"));
			}
		};

		const native = state.__TAURI_INTERNALS__;
		const invoke = native.invoke;
		native.invoke = async (command, args, opts) => {
			if (command === "app_lock_status")
				return {
					enabled: false,
					biometrics: false,
					biometricsAvailable: false,
				};
			if (command === "set_native_glass_dock") {
				const value = args as { payload?: { paintToken?: string } };
				if (!value.payload?.paintToken) return false;
				state.__dockPaints.push(value.payload.paintToken);
				if (stallNext) {
					stallNext = false;
					state.__stalledDockToken = value.payload.paintToken;
					return new Promise(() => {});
				}
				return true;
			}
			return invoke(command, args, opts);
		};
	});

	await openGrid(page);
	const paints = () =>
		page.evaluate(
			() =>
				(window as unknown as { __dockPaints: string[] }).__dockPaints,
		);
	const rail = page.locator('[data-slot="navbar-dock"].reference-tabs');
	// Stall a renewal after Browse has loaded, not an initial renderer
	// that can be replaced while opening the location gate.
	await expect(
		page.locator('[data-slot="grid-cells"] a[href^="/profile/"]').first(),
	).toBeVisible();
	await expect(rail).toHaveAttribute(MARKER, /.+/);
	await page.evaluate(() => {
		(window as unknown as { __stallDock: () => void }).__stallDock();
	});
	const stalledToken = () =>
		page.evaluate(
			() =>
				(window as unknown as { __stalledDockToken: string | null })
					.__stalledDockToken,
		);
	await expect.poll(stalledToken).not.toBeNull();
	const oldToken = await stalledToken();
	await expect(rail).not.toHaveAttribute(MARKER);
	await expect(rail).toHaveCSS("opacity", "1");
	await expect(rail.getByRole("link")).toHaveText([
		"Browse",
		"Activity",
		"Inbox",
		"You",
	]);
	const count = (await paints()).length;
	expect((await paints()).at(-1)).toBe(oldToken);

	await page.evaluate(() => {
		(
			window as unknown as { __dockForeground: () => void }
		).__dockForeground();
	});
	await expect
		.poll(async () => (await paints()).length)
		.toBeGreaterThan(count);
	const now = await rail.getAttribute(MARKER);
	expect(now).not.toBeNull();
	expect(now).not.toBe(oldToken);
	expect((await paints()).at(-1)).toBe(now);
});
