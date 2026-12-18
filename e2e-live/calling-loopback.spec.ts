import { chromium, expect, type Page, test } from "@playwright/test";

import { DEMO_CONVERSATION, installTauriShim } from "../e2e/support/app";

const relay = "http://127.0.0.1:48152";

async function joinVoice(page: Page, token: string, side: "caller" | "callee") {
	await installTauriShim(page, { platform: "ios" });
	await page.goto(new URL(DEMO_CONVERSATION, "http://127.0.0.1:5195").href);
	await page.getByRole("button", { name: "Voice call" }).click();
	const dialog = page.getByRole("dialog", { name: "Voice call" });
	await dialog.getByLabel("Role").selectOption(side);
	await dialog.getByLabel("Invitation code").fill(token);
	await dialog.getByRole("button", { name: "Connect" }).click();
	return dialog;
}

test("two Nightgilt dev clients exchange synthetic audio through the loopback relay", async ({
	browser,
	request,
}) => {
	test.setTimeout(90_000);
	const key = process.env.NIGHTGILT_LOOPBACK_E2E_KEY;
	if (key === undefined)
		throw new Error("The loopback fixture operator is missing");
	const response = await request.post(relay + "/room", {
		headers: { Authorization: "Bearer " + key },
	});
	expect(response.status()).toBe(201);
	const { caller, callee } = (await response.json()) as {
		caller: string;
		callee: string;
	};
	const rightBrowser = await chromium.launch({
		args: [
			"--use-fake-device-for-media-stream",
			"--use-fake-ui-for-media-stream",
			"--autoplay-policy=no-user-gesture-required",
			"--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
			"--no-proxy-server",
		],
	});
	const left = await browser.newContext({ permissions: ["microphone"] });
	const right = await rightBrowser.newContext({
		permissions: ["microphone"],
	});
	const leftPage = await left.newPage();
	const rightPage = await right.newPage();
	const events: string[] = [];
	for (const [side, page] of [
		["left", leftPage],
		["right", rightPage],
	] as const) {
		page.on("websocket", (socket) => {
			if (!socket.url().endsWith("/call")) return;
			const logFrame =
				(event: "framesent" | "framereceived") =>
				({ payload }: { payload: string | Buffer }) => {
					if (typeof payload !== "string") return;
					try {
						const { type, sdp } = JSON.parse(payload) as {
							type?: string;
							sdp?: string;
						};
						events.push(
							`${side} ${event}: ${type ?? "unknown"}${sdp ? ` (${sdp.match(/^a=candidate:/gm)?.length ?? 0} candidates)` : ""}`,
						);
					} catch {
						// Invitation secrets are not logged.
					}
				};
			socket.on("framesent", logFrame("framesent"));
			socket.on("framereceived", logFrame("framereceived"));
			socket.on("close", () => events.push(`${side}: closed`));
		});
	}
	try {
		const [leftDialog, rightDialog] = await Promise.all([
			joinVoice(leftPage, caller, "caller"),
			joinVoice(rightPage, callee, "callee"),
		]);
		for (const dialog of [leftDialog, rightDialog]) {
			await expect(dialog.getByRole("status")).toHaveText("Connected", {
				timeout: 20_000,
			});
			expect(
				await dialog.locator("video").evaluate((video) => {
					const media = (video as HTMLVideoElement).srcObject;
					return (
						media instanceof MediaStream &&
						media
							.getAudioTracks()
							.some((track) => track.readyState === "live")
					);
				}),
			).toBe(true);
		}
		await rightDialog.getByRole("button", { name: "Hang up" }).click();
		await expect(leftDialog.getByRole("status")).toHaveText("Call ended.");
	} catch (error) {
		console.log("Local fixture signal events:", events);
		console.log(
			"Fixture visibility:",
			await leftPage.evaluate(() => document.visibilityState),
			await rightPage.evaluate(() => document.visibilityState),
		);
		throw error;
	} finally {
		await Promise.all([left.close(), right.close()]);
		await rightBrowser.close();
	}
});
