import { toast } from "svelte-sonner";

import { t } from "#lib/i18n/index.ts";
import {
	type PickedMedia,
	pickMultipleMedia,
} from "#lib/platform/media-picker.ts";

export async function pickProfilePhotos(
	isCurrent: () => boolean,
): Promise<PickedMedia[]> {
	try {
		return await pickMultipleMedia("image", isCurrent);
	} catch (error) {
		if (isCurrent()) {
			console.error(error);
			toast.error(t("settings.profile.photos.errors.openPickerFailed"));
		}
		return [];
	}
}
