import { invoke } from "@tauri-apps/api/core";

import { looksLikeIos } from "#lib/platform/os.ts";

export async function reportNativeIncomingCall({
	id,
	handle,
	video,
}: {
	id: string;
	handle: string;
	video: boolean;
}): Promise<boolean> {
	if (!looksLikeIos()) return false;
	try {
		return await invoke<boolean>("callkit_report_incoming", {
			uuid: id,
			handle,
			video,
		});
	} catch {
		return false;
	}
}

export async function startNativeOutgoingCall({
	id,
	handle,
	video,
}: {
	id: string;
	handle: string;
	video: boolean;
}): Promise<boolean> {
	if (!looksLikeIos()) return false;
	try {
		return await invoke<boolean>("callkit_start_outgoing", {
			uuid: id,
			handle,
			video,
		});
	} catch {
		return false;
	}
}

export async function endNativeCall(id?: string): Promise<void> {
	if (!looksLikeIos()) return;
	try {
		await invoke("callkit_end", { uuid: id ?? null });
	} catch {
		// The in-app hang-up still runs if CallKit is unavailable.
	}
}

export async function takeNativeCallAction(): Promise<
	"answer" | "end" | "reset" | null
> {
	if (!looksLikeIos()) return null;
	try {
		const action = await invoke<string | null>("callkit_take_action");
		if (action === "answer" || action === "end" || action === "reset")
			return action;
		return null;
	} catch {
		return null;
	}
}
