import { saveProfilePhotos } from "#lib/api/users/profiles.ts";
import { deepEqual } from "#lib/util/deep-equal.ts";

export async function saveProfilePhotoOrder({
	cacheProfileId,
	saved,
	kept,
}: {
	cacheProfileId: number;
	saved: readonly string[];
	kept: readonly string[];
}): Promise<void> {
	if (deepEqual(kept, saved)) return;
	await saveProfilePhotos({ cacheProfileId, mediaHashes: [...kept] });
}

type SavableForm = {
	medias: readonly { mediaHash: string }[];
	removedPhotos: readonly string[];
};

export function profileFieldsChanged<F extends SavableForm>(
	saved: F,
	sent: F,
): boolean {
	const fields = (form: F) => ({
		...form,
		medias: undefined,
		removedPhotos: undefined,
	});
	return !deepEqual(fields(saved), fields(sent));
}

/**
 * What the server now holds after a profile save whose two requests (the
 * profile fields and the photo order) can succeed or fail independently.
 * A part that succeeded becomes the new baseline even when the other part
 * failed, so a later save compares against what the server really has: if
 * only the photos saved and the user then puts them back, the old order is
 * sent again instead of being skipped as "unchanged". The form itself keeps
 * the user's edits either way, so nothing typed is rolled back or lost.
 */
export function settledProfileBaseline<F extends SavableForm>({
	saved,
	sent,
	keptPhotos,
	profileSaved,
	photosSaved,
}: {
	saved: F;
	sent: F;
	keptPhotos: F["medias"];
	profileSaved: boolean;
	photosSaved: boolean;
}): F {
	const medias = photosSaved ? keptPhotos : saved.medias;
	const base = profileSaved ? sent : saved;
	return { ...base, medias, removedPhotos: [] };
}
