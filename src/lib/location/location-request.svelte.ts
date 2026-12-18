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

/**
 * How long a run waits for the fix itself once permission is settled. The
 * plugin is called with no native timeout, so a fix that never arrives would
 * otherwise leave every "locate me" control disabled for good. The permission
 * prompt is not timed: the person may take as long as they like to answer it.
 */
export const LOCATION_FIX_TIMEOUT_MS = 15_000;
export const FIX_TIMED_OUT = "[timeout] - No location fix arrived in time.";
const timeoutError = new Error(FIX_TIMED_OUT);
const PERMISSION_CHECK_TIMEOUT_MS = 3000;
const permissionCheckTimeout = new Error(
	"Could not read location permission in time.",
);

function within<T>(work: Promise<T>, ms: number, onTimeout: Error): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	return Promise.race([
		work,
		new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(onTimeout), ms);
		}),
	]).finally(() => clearTimeout(timer));
}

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
	if (error === timeoutError) {
		return { status: "error", error: FIX_TIMED_OUT, reason: "failed" };
	}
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
		fixTimeoutMs = LOCATION_FIX_TIMEOUT_MS,
	}: {
		prompt?: boolean;
		fixTimeoutMs?: number;
	} = {}): Promise<LocationOutcome> {
		if (!isMobilePlatform()) return { status: "unsupported" };
		const generation = this.#generation.next();
		this.pending = true;
		const superseded = () => this.#generation.isStale(generation);
		try {
			// Querying permission is not a user prompt and should never
			// leave location controls disabled if the native bridge hangs.
			let permissions = await within(
				checkPermissions(),
				PERMISSION_CHECK_TIMEOUT_MS,
				permissionCheckTimeout,
			);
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
			} = await within(
				getCurrentPosition({
					enableHighAccuracy: true,
					timeout: 0,
					maximumAge: 0,
				}),
				fixTimeoutMs,
				timeoutError,
			);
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

registerAccountCache({
	reset: () => {
		locationRequest.abort();
		locationRequest.lastFix = null;
		locationRequest.lastFixAt = null;
	},
});
