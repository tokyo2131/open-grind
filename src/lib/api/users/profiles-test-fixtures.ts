import type { ProfileUpdate } from "./profiles";

export const PROFILE_ID = 123;

export function update(patch: Partial<ProfileUpdate> = {}): ProfileUpdate {
	return { approximateDistance: false, profileTags: [], ...patch };
}

export function fullProfile() {
	return {
		profileId: PROFILE_ID,
		age: 25,
		socialNetworks: {
			twitter: { userId: "tw" },
			facebook: { userId: "fb" },
		},
		medias: [{ mediaHash: "a" }, { mediaHash: "b" }],
	};
}

export function maskedProfile(displayName: string) {
	const emptied = Object.fromEntries(
		[
			"aboutMe",
			"age",
			"ethnicity",
			"relationshipStatus",
			"bodyType",
			"sexualPosition",
			"hivStatus",
			"lastTestedDate",
			"height",
			"weight",
			"seen",
			"onlineUntil",
			"distance",
			"profileImageMediaHash",
			"identity",
			"lastChatTimestamp",
			"lastViewed",
			"nsfw",
			"lastUpdatedTime",
			"genders",
			"pronouns",
			"tapType",
			"lastReceivedTapTimestamp",
		].map((field) => [field, null]),
	);
	return {
		...emptied,
		profileId: PROFILE_ID,
		displayName,
		showAge: false,
		showDistance: false,
		approximateDistance: false,
		isFavorite: false,
		isNew: false,
		tapped: false,
		grindrTribes: [],
		lookingFor: [],
		medias: [],
		hashtags: [],
		profileTags: [],
		meetAt: [],
		vaccines: [],
		socialNetworks: {},
	};
}
