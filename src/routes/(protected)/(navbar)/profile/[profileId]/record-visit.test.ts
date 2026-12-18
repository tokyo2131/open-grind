import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	recordProfileViewMock,
	getPreferencesMock,
	showErrorToastMock,
	preferencesSnapshotMock,
} = vi.hoisted(() => ({
	recordProfileViewMock: vi.fn(),
	getPreferencesMock: vi.fn(),
	preferencesSnapshotMock: vi.fn(),
	showErrorToastMock: vi.fn(),
}));

vi.mock("#lib/api/error-toast.ts", () => ({
	showErrorToast: showErrorToastMock,
}));
vi.mock("#lib/api/interest/views.ts", () => ({
	recordProfileView: recordProfileViewMock,
}));
vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	getPreferences: getPreferencesMock,
	profileViewSharingAllowed: () => {
		const { incognitoMode, revealProfileViews } = preferencesSnapshotMock();
		return !incognitoMode && revealProfileViews;
	},
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { forgetProfileVisits, recordProfileVisit } from "./record-visit";

const PROFILE_ID = 100001;
const OUR_ID = 42;

beforeEach(() => {
	vi.clearAllMocks();
	forgetProfileVisits();
	recordProfileViewMock.mockResolvedValue(undefined);
	getPreferencesMock.mockResolvedValue({ revealProfileViews: true });
	preferencesSnapshotMock.mockReturnValue({ revealProfileViews: true });
});

describe("recordProfileVisit", () => {
	it("records a view when the preference is on", async () => {
		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		expect(recordProfileViewMock).toHaveBeenCalledExactlyOnceWith({
			profileId: PROFILE_ID,
		});
		expect(showErrorToastMock).not.toHaveBeenCalled();
	});

	it("records nothing when the preference is off", async () => {
		getPreferencesMock.mockResolvedValue({ revealProfileViews: false });

		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		expect(getPreferencesMock).toHaveBeenCalledOnce();
		expect(recordProfileViewMock).not.toHaveBeenCalled();
	});

	it("does not send a view from Nightgilt while Incognito is on", async () => {
		getPreferencesMock.mockResolvedValue({
			incognitoMode: true,
			revealProfileViews: true,
		});

		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		expect(recordProfileViewMock).not.toHaveBeenCalled();
	});

	it("drops a held visit when its account has been reset", async () => {
		const read = Promise.withResolvers<{ revealProfileViews: boolean }>();
		getPreferencesMock.mockReturnValueOnce(read.promise);
		const visit = recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});
		clearAccountCaches();
		read.resolve({ revealProfileViews: true });
		await visit;

		expect(recordProfileViewMock).not.toHaveBeenCalled();
		expect(showErrorToastMock).not.toHaveBeenCalled();
	});

	it.each([
		{ revealProfileViews: false },
		{ revealProfileViews: true, incognitoMode: true },
	])(
		"does not use stale consent when current settings are %o",
		async (latest) => {
			const read = Promise.withResolvers<{
				revealProfileViews: boolean;
			}>();
			getPreferencesMock.mockReturnValueOnce(read.promise);
			const visit = recordProfileVisit({
				profileId: PROFILE_ID,
				ourProfileId: OUR_ID,
			});
			preferencesSnapshotMock.mockReturnValue(latest);
			read.resolve({ revealProfileViews: true });
			await visit;

			expect(recordProfileViewMock).not.toHaveBeenCalled();
		},
	);

	it("does not report an obsolete failure over the replacement account", async () => {
		const request = Promise.withResolvers<void>();
		recordProfileViewMock.mockReturnValueOnce(request.promise);
		const visit = recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});
		await Promise.resolve();
		expect(recordProfileViewMock).toHaveBeenCalledOnce();
		clearAccountCaches();
		request.reject(new Error("Old view failed"));
		await visit;
		expect(showErrorToastMock).not.toHaveBeenCalled();
	});

	it("records nothing for a non-numeric profile id", async () => {
		await recordProfileVisit({
			profileId: Number("nobody"),
			ourProfileId: OUR_ID,
		});

		expect(recordProfileViewMock).not.toHaveBeenCalled();
	});

	it("records nothing on our own profile", async () => {
		await recordProfileVisit({ profileId: OUR_ID, ourProfileId: OUR_ID });

		expect(recordProfileViewMock).not.toHaveBeenCalled();
	});

	it("toasts instead of rejecting when the view fails to record", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const failure = new Error("offline");
		recordProfileViewMock.mockRejectedValueOnce(failure);

		await expect(
			recordProfileVisit({ profileId: PROFILE_ID, ourProfileId: OUR_ID }),
		).resolves.toBeUndefined();

		expect(showErrorToastMock).toHaveBeenCalledExactlyOnceWith({
			label: "Couldn’t record your view of this profile",
			error: failure,
		});
	});

	it("toasts when the preference cannot be read", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const failure = new Error("unreadable");
		getPreferencesMock.mockRejectedValueOnce(failure);

		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		expect(recordProfileViewMock).not.toHaveBeenCalled();
		expect(showErrorToastMock).toHaveBeenCalledExactlyOnceWith({
			label: "Couldn’t record your view of this profile",
			error: failure,
		});
	});

	it("records a profile once however often it is visited", async () => {
		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});
		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		expect(recordProfileViewMock).toHaveBeenCalledOnce();
		expect(getPreferencesMock).toHaveBeenCalledOnce();
	});

	it("records a profile again once its visits are forgotten", async () => {
		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		forgetProfileVisits();
		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		expect(recordProfileViewMock).toHaveBeenCalledTimes(2);
	});

	it("forgets its visits on sign-out", async () => {
		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		clearAccountCaches();
		await recordProfileVisit({
			profileId: PROFILE_ID,
			ourProfileId: OUR_ID,
		});

		expect(recordProfileViewMock).toHaveBeenCalledTimes(2);
	});
});
