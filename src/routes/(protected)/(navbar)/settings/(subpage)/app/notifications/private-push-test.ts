import { invoke } from "@tauri-apps/api/core";

export async function privatePushTestAvailable(): Promise<boolean> {
	return invoke<boolean>("nightgilt_private_push_test_available");
}

export async function preparePrivatePushTest(): Promise<void> {
	await invoke("nightgilt_private_push_test");
}
