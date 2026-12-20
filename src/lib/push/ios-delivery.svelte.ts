import { invoke } from "@tauri-apps/api/core";
import z from "zod";

import { currentPlatform } from "#lib/platform/os.ts";

const iosDeliverySchema = z.enum(["direct", "helper"]).nullable();
const PROBE_TIMEOUT_MS = 2_000;

type ProbeResult = "direct" | "helper" | "unsupported" | "failed";
type ProbeState = "idle" | "loading" | ProbeResult;

let state = $state<ProbeState>("idle");
let hydration: Promise<void> | null = null;

async function readDelivery(): Promise<ProbeResult> {
	let timeout: ReturnType<typeof setTimeout> | undefined;
	try {
		const reply = await Promise.race([
			invoke("push_ios_delivery"),
			new Promise<never>((_, reject) => {
				timeout = setTimeout(reject, PROBE_TIMEOUT_MS);
			}),
		]);
		return iosDeliverySchema.parse(reply) ?? "unsupported";
	} catch {
		return "failed";
	} finally {
		clearTimeout(timeout);
	}
}

export async function hydrateIosDelivery(): Promise<void> {
	if (currentPlatform() !== "ios") return;
	if (state === "direct" || state === "helper" || state === "unsupported")
		return;
	if (hydration) return hydration;
	state = "loading";
	hydration = readDelivery()
		.then((result) => {
			state = result;
		})
		.finally(() => {
			hydration = null;
		});
	return hydration;
}

export function iosDeliveryStatus(): ProbeState {
	return state;
}

export function deliversDirectlyOnIos(): boolean {
	return state === "direct";
}

export function deliversThroughHelperOnIos(): boolean {
	return state === "helper";
}
