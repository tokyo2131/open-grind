// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import SavedTextsPrivacy from "./SavedTextsPrivacy.svelte";

const { consent, setConsent, platform, lock } = vi.hoisted(() => ({
	consent: vi.fn(),
	setConsent: vi.fn(),
	platform: { ios: true },
	lock: { allows: true },
}));
vi.mock("#lib/chat/saved-chat-history.ts", () => ({
	savedChatHistory: { consent, setConsent },
}));
vi.mock("#lib/platform/os.ts", () => ({ looksLikeIos: () => platform.ios }));
vi.mock("#lib/platform/app-lock.svelte.ts", () => ({
	appLockCanShowContent: () => lock.allows,
}));
vi.mock("#lib/api/app-lifecycle.svelte.ts", () => ({
	appLifecycle: { active: true },
}));

const erase = () => screen.getByRole("button", { name: "Turn off and erase" });
async function showConfirm() {
	await screen.findByText(
		"Saved texts are enabled for this account on this iPhone.",
	);
	await fireEvent.click(erase());
}
let documentHidden = false;
beforeEach(() => {
	documentHidden = false;
	vi.spyOn(document, "hidden", "get").mockImplementation(
		() => documentHidden,
	);
	platform.ios = true;
	lock.allows = true;
	consent.mockReset().mockResolvedValue(true);
	setConsent.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

it("erases only after explicit confirmation and does not enable", async () => {
	render(SavedTextsPrivacy);
	await showConfirm();
	expect(setConsent).not.toHaveBeenCalled();
	const confirm = screen.getByRole("button", { name: "Erase saved texts" });
	await fireEvent.click(confirm);
	await screen.findByText("Saved texts erased on this iPhone.");
	expect(setConsent).toHaveBeenCalledExactlyOnceWith(false);
	expect(
		screen.queryByRole("button", { name: "Turn off and erase" }),
	).toBeNull();
});

it("makes an unavailable vault distinct from a confirmed off setting", async () => {
	consent.mockRejectedValueOnce(new Error("app locked"));
	render(SavedTextsPrivacy);
	await screen.findByText(
		"Saved texts are unavailable. Unlock Nightgilt and try again.",
	);
	expect(
		screen.queryByText("Saved texts are off for this account."),
	).toBeNull();
	expect(setConsent).not.toHaveBeenCalled();
});

it("does not probe the vault when the app is locked or on another platform", async () => {
	lock.allows = false;
	const view = render(SavedTextsPrivacy);
	await tick();
	expect(consent).not.toHaveBeenCalled();
	view.unmount();
	platform.ios = false;
	lock.allows = true;
	render(SavedTextsPrivacy);
	await tick();
	expect(
		screen.queryByRole("heading", { name: "Saved texts on this iPhone" }),
	).toBeNull();
	expect(consent).not.toHaveBeenCalled();
});

it("cancels an old confirmation on account change", async () => {
	render(SavedTextsPrivacy);
	await showConfirm();
	clearAccountCaches();
	await tick();
	expect(
		screen.queryByRole("button", { name: "Erase saved texts" }),
	).toBeNull();
	expect(setConsent).not.toHaveBeenCalled();
});

it("does not report erasure as successful when native storage refuses it", async () => {
	setConsent.mockRejectedValueOnce(new Error("locked"));
	render(SavedTextsPrivacy);
	await showConfirm();
	await fireEvent.click(
		screen.getByRole("button", { name: "Erase saved texts" }),
	);
	await screen.findByText(
		"Couldn’t confirm that saved texts were erased. Unlock Nightgilt and try again.",
	);
	expect(screen.queryByText("Saved texts erased on this iPhone.")).toBeNull();
});

it("requires fresh confirmation after the app returns from the background", async () => {
	render(SavedTextsPrivacy);
	await showConfirm();
	documentHidden = true;
	document.dispatchEvent(new Event("visibilitychange"));
	await tick();
	expect(
		screen.queryByRole("button", { name: "Erase saved texts" }),
	).toBeNull();

	documentHidden = false;
	document.dispatchEvent(new Event("visibilitychange"));
	await screen.findByText(
		"Saved texts are enabled for this account on this iPhone.",
	);
	expect(
		screen.queryByRole("button", { name: "Erase saved texts" }),
	).toBeNull();
	expect(setConsent).not.toHaveBeenCalled();
});

it("drops a delayed native status after account ownership changes", async () => {
	let finish!: (enabled: boolean) => void;
	consent.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	render(SavedTextsPrivacy);
	await vi.waitFor(() => expect(consent).toHaveBeenCalledOnce());
	clearAccountCaches();
	finish(true);
	await tick();
	expect(
		screen.queryByRole("heading", { name: "Saved texts on this iPhone" }),
	).toBeNull();
	expect(setConsent).not.toHaveBeenCalled();
});
