import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

import { installTauriShim } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";

const route = "/settings/app/display";
const incoming = {
	format: "nightgilt-display-settings",
	version: 1,
	mode: "light",
	units: "imperial",
	palette: { preset: "tide" },
};
test.use({ viewport: { width: 320, height: 690 } });

test("compact iPhone Settings restores reviewed display preferences without altering privacy", async ({
	page,
}) => {
	await page.route("https://**/*", (request) => request.abort());
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			appearance: { nativeGlass: false },
			appearanceMode: "system",
			units: "imperial",
			systemUnitsPending: false,
			incognitoMode: true,
			revealProfileViews: false,
		},
	});
	await page.goto(route);
	const metric = page.getByRole("radio", { name: "Metric", exact: true });
	const imperial = page.getByRole("radio", { name: "Imperial", exact: true });
	await metric.click();
	await expect
		.poll(async () => (await storedPreferences(page))?.units)
		.toBe("metric");
	const details = page
		.locator("details")
		.filter({
			has: page
				.locator("summary")
				.and(
					page.getByText("Display settings backup", { exact: true }),
				),
		});
	await details.locator("summary").click();
	const input = details.getByRole("textbox", {
		name: "Paste display backup JSON",
	});
	await input.fill(JSON.stringify(incoming));
	await details
		.getByRole("button", { name: "Preview display settings" })
		.click();
	await expect(details.getByText("Light", { exact: true })).toBeVisible();
	expect(await storedPreferences(page)).toMatchObject({
		appearanceMode: "system",
		units: "metric",
	});
	await details
		.getByRole("button", { name: "Apply display settings" })
		.click();
	await expect(details.getByText("Display settings restored.")).toBeVisible();
	await expect(input).toBeFocused();
	await expect(imperial).toBeChecked();
	await expect(
		page.getByRole("radio", { name: "Light", exact: true }),
	).toBeChecked();
	expect(await storedPreferences(page)).toMatchObject({
		appearanceMode: "light",
		units: "imperial",
		appearance: { preset: "tide", nativeGlass: false },
		incognitoMode: true,
		revealProfileViews: false,
	});
	await page.reload();
	await expect(imperial).toBeChecked();
	await expect(
		page.getByRole("radio", { name: "Light", exact: true }),
	).toBeChecked();
	await expect(
		page
			.locator("summary")
			.and(page.getByText("Theme backup", { exact: true })),
	).toBeVisible();
});

test("previews a selected display backup file, rejecting unrelated data", async ({
	page,
}) => {
	await page.route("https://**/*", (request) => request.abort());
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			appearanceMode: "system",
			units: "metric",
			incognitoMode: true,
		},
	});
	await page.goto(route);
	await page
		.locator("summary")
		.and(page.getByText("Display settings backup", { exact: true }))
		.click();
	const picker = page.getByLabel("Choose a display backup file");
	await expect(picker).toBeEnabled();
	const useFile = (data: object) =>
		picker.setInputFiles({
			name: "settings.json",
			mimeType: "application/json",
			buffer: Buffer.from(JSON.stringify(data)),
		});
	const apply = page.getByRole("button", { name: "Apply display settings" });
	await useFile({ ...incoming, incognitoMode: false });
	await expect(page.getByRole("alert")).toContainText(
		"valid Nightgilt display backup",
	);
	await expect(apply).toHaveCount(0);
	await useFile(incoming);
	await expect(apply).toBeVisible();
	expect(await storedPreferences(page)).toMatchObject({
		appearanceMode: "system",
		units: "metric",
		incognitoMode: true,
	});
	await apply.click();
	await expect(page.getByText("Display settings restored.")).toBeVisible();
	expect(await storedPreferences(page)).toMatchObject({
		appearanceMode: "light",
		units: "imperial",
		incognitoMode: true,
	});
});

test("file sharing exports only display settings when the browser supports it", async ({
	page,
}) => {
	await page.route("https://**/*", (request) => request.abort());
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			appearanceMode: "dark",
			units: "imperial",
			incognitoMode: true,
			notificationsEnabled: true,
			hapticFeedback: true,
		},
	});
	await page.addInitScript(() => {
		const exportResults: { name: string; text: string }[] = [];
		Object.assign(window, { __displayExportResults: exportResults });
		Object.defineProperties(navigator, {
			canShare: { value: () => true },
			share: {
				value: async ({ files }: ShareData) => {
					const [file] = files ?? [];
					if (file)
						exportResults.push({
							name: file.name,
							text: await file.text(),
						});
				},
			},
		});
	});
	await page.goto(route);
	await page
		.locator("summary")
		.and(page.getByText("Display settings backup", { exact: true }))
		.click();
	const readShare = () =>
		page.evaluate(
			() =>
				Reflect.get(window, "__displayExportResults") as {
					name: string;
					text: string;
				}[],
		);
	expect(await readShare()).toEqual([]);
	await page
		.getByRole("button", { name: "Share a display settings file" })
		.click();
	await expect.poll(async () => (await readShare()).length).toBe(1);
	const [exported] = await readShare();
	expect(exported?.name).toBe("nightgilt-display-settings.json");
	expect(JSON.parse(exported!.text)).toEqual({
		format: "nightgilt-display-settings",
		version: 2,
		hapticFeedback: true,
		mode: "dark",
		units: "imperial",
		palette: { preset: "nightgilt" },
	});
});

test("downloads a portable backup and restores its haptics without touching privacy", async ({
	page,
}) => {
	await page.route("https://**/*", (request) => request.abort());
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			appearanceMode: "system",
			hapticFeedback: false,
			incognitoMode: true,
		},
	});
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "canShare", { value: () => false });
	});
	await page.goto(route);
	await page
		.locator("summary")
		.and(page.getByText("Display settings backup", { exact: true }))
		.click();
	const download = page.waitForEvent("download");
	await page
		.getByRole("button", { name: "Download a settings backup file" })
		.click();
	const exported = await download;
	expect(exported.suggestedFilename()).toBe(
		"nightgilt-display-settings.json",
	);
	const path = await exported.path();
	expect(path).not.toBeNull();
	const data = JSON.parse(await readFile(path, "utf8")) as object;
	expect(data).toEqual({
		format: "nightgilt-display-settings",
		version: 2,
		mode: "system",
		units: expect.any(String),
		palette: { preset: "nightgilt" },
		hapticFeedback: false,
	});

	const picker = page.getByLabel("Choose a display backup file");
	await picker.setInputFiles({
		name: exported.suggestedFilename(),
		mimeType: "application/json",
		buffer: Buffer.from(JSON.stringify({ ...data, hapticFeedback: true })),
	});
	await expect(page.getByText("On", { exact: true })).toBeVisible();
	expect((await storedPreferences(page))?.hapticFeedback).toBe(false);
	await page.getByRole("button", { name: "Apply display settings" }).click();
	await expect(page.getByText("Display settings restored.")).toBeVisible();
	expect(await storedPreferences(page)).toMatchObject({
		hapticFeedback: true,
		incognitoMode: true,
	});
});
