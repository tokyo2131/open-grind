import { invoke } from "@tauri-apps/api/core";
import z from "zod";

const statusSchema = z.object({
	cachedItems: z.int().nonnegative(),
	cachedBytes: z.int().nonnegative(),
	stagedItems: z.int().nonnegative(),
	stagedBytes: z.int().nonnegative(),
});

export type MediaLibraryStatus = z.infer<typeof statusSchema>;

export async function mediaLibraryStatus(): Promise<MediaLibraryStatus> {
	if (__DEMO__) {
		return {
			cachedItems: 0,
			cachedBytes: 0,
			stagedItems: 0,
			stagedBytes: 0,
		};
	}
	return statusSchema.parse(await invoke("media_library_status"));
}

export async function clearMediaLibrary(): Promise<MediaLibraryStatus> {
	if (__DEMO__) return mediaLibraryStatus();
	return statusSchema.parse(await invoke("clear_media_library"));
}
