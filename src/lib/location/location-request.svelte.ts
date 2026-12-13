import {
	checkPermissions,
	getCurrentPosition,
	requestPermissions,
} from "@tauri-apps/plugin-geolocation";

import { registerAccountCache } from "#lib/api/account-caches.ts";
import { normalizeCoordinates } from "#lib/model/geohash.ts";
import { isMobilePlatform } from "#lib/platform/os.ts";
import { now } from "#lib/util/clock.ts";
import { Generation } from "#lib/util/generation.ts";

export type Coordinates = { lat: number; lon: number };
type Fix = Coordinates & { accuracyMeters: number };

export type MissingLocationGrant = "permission" | "precision";
export type LocationErrorReason = "disabled" | "failed";

export type LocationOutcome =
	| { status: "ok"; coords: Fix }
	| { status: "denied"; missing: MissingLocationGrant }
	| { status: "aborted" }
	| { status: "unsupported" }
	| { status: "error"; error: unknown; reason: LocationErrorReason };

const PLUGIN_ERROR_CODE = /^\[(\w+)\]/;

// A negative accuracy is Apple's signal that the coordinates are invalid.
// Longitude is wrapped so a world-copy reading stays on the same meridian.
function acceptedFix({
	latitude,
	longitude,
	accuracy,
}: {
	latitude: number;
	longitude: number;
	accuracy: number;
}): Fix | null {
	if (Number.isFinite(accuracy) && accuracy < 0) return null;
	try {
		const { lat, lon } = normalizeCoordinates({
			lat: latitude,
			lon: longitude,
		});
		return {
			lat,
			lon,
			accuracyMeters: Number.isFinite(accuracy) ? accuracy : 0,
		};
	} catch {
		return null;
	}
}

function failureOutcome(error: unknown): LocationOutcome {
	const code =
		typeof error === "string"
			? PLUGIN_ERROR_CODE.exec(error)?.[1]
			: undefined;
	switch (code) {
		case "denied":
			return { status: "denied", missing: "permission" };
		case "disabled":
			return { status: "error", error, reason: code };
		default:
			return { status: "error", error, reason: "failed" };
	}
}

class LocationRequest {
	pending = $state(false);
	lastFix = $state<Fix | null>(null);
	lastFixAt: number | null = null;
	#generation = new Generation();

	get generation(): number {
		return this.#generation.current;
	}

	abort(): void {
		this.#generation.next();
		this.pending = false;
	}

	abortStale(generation: number): void {
		if (!this.#generation.isStale(generation)) this.abort();
	}

	async run({
		prompt = true,
	}: { prompt?: boolean } = {}): Promise<LocationOutcome> {
		if (!isMobilePlatform()) return { status: "unsupported" };
		const generation = this.#generation.next();
		this.pending = true;
		const superseded = () => this.#generation.isStale(generation);
		try {
			let permissions = await checkPermissions();
			if (superseded()) return { status: "aborted" };
			if (
				prompt &&
				(permissions.location === "prompt" ||
					permissions.location === "prompt-with-rationale")
			) {
				permissions = await requestPermissions(["location"]);
				if (superseded()) return { status: "aborted" };
			}
			if (permissions.location !== "granted")
				return {
					status: "denied",
					missing:
						permissions.coarseLocation === "granted"
							? "precision"
							: "permission",
				};
			const {
				coords: { latitude, longitude, accuracy },
			} = await getCurrentPosition({
				enableHighAccuracy: true,
				timeout: 0,
				maximumAge: 0,
			});
			if (superseded()) return { status: "aborted" };
			const fix = acceptedFix({ latitude, longitude, accuracy });
			if (fix === null) {
				return {
					status: "error",
					error: "invalid-fix",
					reason: "failed",
				};
			}
			this.lastFix = fix;
			this.lastFixAt = now();
			return { status: "ok", coords: fix };
		} catch (error) {
			if (superseded()) return { status: "aborted" };
			return failureOutcome(error);
		} finally {
			if (!superseded()) this.pending = false;
		}
	}
}

export const locationRequest = new LocationRequest();

registerAccountCache({ reset: () => locationRequest.abort() });
