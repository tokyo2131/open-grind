// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const profiles = vi.hoisted(() => ({
	updateOwnProfile: vi.fn(() => Promise.resolve()),
	uploadProfilePhoto: vi.fn(),
	getProfileUploadedPhotos: vi.fn(),
	deleteProfilePhotos: vi.fn(),
}));
const photoOrder = vi.hoisted(() => ({
	saveProfilePhotoOrder: vi.fn(() => Promise.resolve()),
}));
const sonner = vi.hoisted(() => ({
	toast: { success: vi.fn(), error: vi.fn() },
}));
const errorToast = vi.hoisted(() => ({ showErrorToast: vi.fn() }));

vi.mock("#lib/api/users/profiles.ts", () => profiles);
vi.mock("./profile-photo-order", async (importOriginal) => ({
	...(await importOriginal<object>()),
	saveProfilePhotoOrder: photoOrder.saveProfilePhotoOrder,
}));
vi.mock("svelte-sonner", () => sonner);
vi.mock("#lib/api/error-toast.ts", () => errorToast);
vi.mock("#lib/components/shared/unsaved-changes-guard.svelte.ts", () => ({
	guardUnsavedChanges: vi.fn(),
}));
vi.mock("#lib/api/feature-flags-state.svelte.ts", () => ({
	isTagKeyOfferedNow: () => true,
	isTribeOfferedNow: () => true,
}));

import { runningOn } from "#lib/test/platform.ts";
import { fullProfile } from "../../../profile/[profileId]/pager/profile-pager-test-helpers";
import ProfileForm from "./ProfileForm.svelte";

const OUR_ID = 4242;

class InertObserver {
	observe() {}
	unobserve() {}
	disconnect() {}
	takeRecords() {
		return [];
	}
}
vi.stubGlobal("IntersectionObserver", InertObserver);
vi.stubGlobal("ResizeObserver", InertObserver);
window.matchMedia ??= ((query: string) => ({
	matches: false,
	media: query,
	addEventListener() {},
	removeEventListener() {},
	addListener() {},
	removeListener() {},
	onchange: null,
	dispatchEvent: () => false,
})) as typeof window.matchMedia;

function renderForm({ photos = [] }: { photos?: string[] } = {}) {
	const profile = {
		...fullProfile({ profileId: OUR_ID, displayName: "Ben", age: 22 }),
		aboutMe: "Hello",
		showAge: true,
		showPosition: true,
		showTribes: true,
		tribesImInto: [],
		vaccines: [],
		approximateDistance: false,
		showDistance: true,
		medias: photos.map((mediaHash) => ({ mediaHash, state: 1 })),
	};
	return render(ProfileForm, {
		props: {
			profile: profile as never,
			genders: [],
			pronouns: [],
			tags: [],
			ourProfileId: OUR_ID,
		},
	});
}

function nameInput(container: HTMLElement): HTMLInputElement | null {
	return (
		[...container.querySelectorAll<HTMLInputElement>("input")].find(
			(input) => input.value === "Ben",
		) ?? null
	);
}

function saveButton() {
	return screen.queryByRole<HTMLButtonElement>("button", { name: /save/i });
}

beforeEach(() => {
	runningOn("ios");
	if (Reflect.get(Element.prototype, "scrollIntoView") === undefined)
		Element.prototype.scrollIntoView = () => {};
	profiles.updateOwnProfile.mockReset().mockResolvedValue(undefined);
	photoOrder.saveProfilePhotoOrder.mockReset().mockResolvedValue(undefined);
	sonner.toast.success.mockClear();
	errorToast.showErrorToast.mockClear();
});
afterEach(() => cleanup());

describe("ProfileForm editing", () => {
	async function reorderFirstPhoto(container: HTMLElement) {
		const first = container.querySelector<HTMLElement>(
			'[data-slot="media-slot-cell"]',
		)!;
		first.focus();
		await fireEvent.keyDown(first, { key: " " });
		await fireEvent.keyDown(first, { key: "ArrowRight" });
		await fireEvent.keyDown(first, { key: "Enter" });
	}

	it("saves a photo-only reorder without writing the other profile fields", async () => {
		const { container } = renderForm({ photos: ["first", "second"] });
		await reorderFirstPhoto(container);
		await fireEvent.click(saveButton()!);

		await vi.waitFor(() => expect(saveButton()).toBeNull());
		expect(
			photoOrder.saveProfilePhotoOrder,
		).toHaveBeenCalledExactlyOnceWith({
			cacheProfileId: OUR_ID,
			saved: ["first", "second"],
			kept: ["second", "first"],
		});
		expect(profiles.updateOwnProfile).not.toHaveBeenCalled();
	});

	it("retries only the photo order if the text already saved", async () => {
		photoOrder.saveProfilePhotoOrder.mockRejectedValueOnce(
			new Error("offline"),
		);
		const { container } = renderForm({ photos: ["first", "second"] });
		await fireEvent.input(nameInput(container)!, {
			target: { value: "Benji" },
		});
		await reorderFirstPhoto(container);
		await fireEvent.click(saveButton()!);
		await vi.waitFor(() =>
			expect(errorToast.showErrorToast).toHaveBeenCalledOnce(),
		);

		await fireEvent.click(saveButton()!);
		await vi.waitFor(() => expect(saveButton()).toBeNull());
		expect(photoOrder.saveProfilePhotoOrder).toHaveBeenCalledTimes(2);
		expect(profiles.updateOwnProfile).toHaveBeenCalledOnce();
	});

	it("refuses to save an about-me longer than the limit", async () => {
		const { container } = renderForm();
		const about = container.querySelector("textarea");
		expect(about).not.toBeNull();
		await fireEvent.input(about!, { target: { value: "x".repeat(256) } });
		const button = saveButton();
		expect(button).not.toBeNull();
		expect(button?.disabled).toBe(true);
		await fireEvent.click(button!);
		expect(profiles.updateOwnProfile).not.toHaveBeenCalled();
	});

	it("offers no save until something changes", () => {
		renderForm();

		expect(saveButton()).toBeNull();
	});

	it("sends an edited name and about-me alongside the untouched fields", async () => {
		const { container } = renderForm();

		const name = nameInput(container);
		expect(name).not.toBeNull();
		await fireEvent.input(name!, { target: { value: "Benji" } });
		const about = container.querySelector("textarea");
		expect(about).not.toBeNull();
		await fireEvent.input(about!, { target: { value: "  New bio  " } });

		const button = saveButton();
		expect(button).not.toBeNull();
		await fireEvent.click(button!);
		await vi.waitFor(() =>
			expect(profiles.updateOwnProfile).toHaveBeenCalledOnce(),
		);

		const [{ cacheProfileId, profile }] = profiles.updateOwnProfile.mock
			.calls[0] as unknown as [
			{ cacheProfileId: number; profile: Record<string, unknown> },
		];
		expect(cacheProfileId).toBe(OUR_ID);
		expect(profile.displayName).toBe("Benji");
		expect(profile.aboutMe).toBe("New bio");
		expect(profile.age).toBe(22);
		expect(profile.showAge).toBe(true);
		expect(profile.showDistance).toBe(true);
		expect(profile.approximateDistance).toBe(false);
		await vi.waitFor(() =>
			expect(sonner.toast.success).toHaveBeenCalledWith(
				"Profile updated",
			),
		);
	});

	it("clears the save bar once the edit is saved", async () => {
		const { container } = renderForm();
		const name = nameInput(container);
		await fireEvent.input(name!, { target: { value: "Benji" } });
		await fireEvent.click(saveButton()!);

		await vi.waitFor(() => expect(saveButton()).toBeNull());
	});

	it("keeps the edit and reports the failure when the save is refused", async () => {
		profiles.updateOwnProfile.mockImplementationOnce(() =>
			Promise.reject(new Error("offline")),
		);
		const { container } = renderForm();
		const name = nameInput(container);
		await fireEvent.input(name!, { target: { value: "Benji" } });
		await fireEvent.click(saveButton()!);

		await vi.waitFor(() =>
			expect(errorToast.showErrorToast).toHaveBeenCalledOnce(),
		);
		expect(sonner.toast.success).not.toHaveBeenCalled();
		expect(saveButton()).not.toBeNull();
	});
});
