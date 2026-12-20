export type PrepScheme = "daily" | "on_demand";
export type PrepDoseRole = "daily" | "loading" | "plus24" | "plus48";

export type PrepDoseEvent = {
	takenAt: number;
	scheme: PrepScheme;
	doseRole: PrepDoseRole;
};

export type PrepProtectionStatus =
	| { state: "protected"; sinceMs: number }
	| {
			state: "building";
			detail:
				| "awaiting_plus24"
				| "awaiting_plus48"
				| "awaiting_daily_streak";
	  }
	| { state: "unprotected" }
	| { state: "unknown" };

const HOUR_MS = 60 * 60 * 1000;
const DAILY_GRACE_MS = 48 * HOUR_MS;
const DAILY_MIN_CADENCE_MS = 20 * HOUR_MS;
const DAILY_MAX_CADENCE_MS = 36 * HOUR_MS;
const DAILY_MISSED_DAY_MAX_MS = 2 * DAILY_MAX_CADENCE_MS;
const DAILY_DOSES_FOR_PROTECTION = 7;
const LOADING_ONSET_MS = 2 * HOUR_MS;
const PLUS24_DUE_MS = 24 * HOUR_MS;
const PLUS48_DUE_MS = 48 * HOUR_MS;
const FOLLOWUP_GRACE_MS = 6 * HOUR_MS;
const SEQUENCE_ORPHAN_WINDOW_MS = 72 * HOUR_MS;
const COURSE_COMPLETE_GRACE_MS = 24 * HOUR_MS;

function computeDailyStatus(
	events: PrepDoseEvent[],
	now: number,
): PrepProtectionStatus {
	if (events.length === 0) return { state: "unknown" };
	const sorted = [...events].sort((a, b) => a.takenAt - b.takenAt);
	const last = sorted[sorted.length - 1];
	if (last === undefined || now - last.takenAt > DAILY_GRACE_MS) {
		return { state: "unprotected" };
	}

	let streak = 1;
	let missedDayUsed = false;
	for (let i = sorted.length - 1; i > 0; i--) {
		const current = sorted[i];
		const previous = sorted[i - 1];
		if (current === undefined || previous === undefined) break;
		const gapMs = current.takenAt - previous.takenAt;
		if (gapMs >= DAILY_MIN_CADENCE_MS && gapMs <= DAILY_MAX_CADENCE_MS) {
			streak += 1;
			continue;
		}
		if (
			!missedDayUsed &&
			gapMs > DAILY_MAX_CADENCE_MS &&
			gapMs <= DAILY_MISSED_DAY_MAX_MS
		) {
			missedDayUsed = true;
			continue;
		}
		break;
	}

	if (streak >= DAILY_DOSES_FOR_PROTECTION) {
		const since = sorted[sorted.length - DAILY_DOSES_FOR_PROTECTION];
		return { state: "protected", sinceMs: since?.takenAt ?? last.takenAt };
	}
	return { state: "building", detail: "awaiting_daily_streak" };
}

type OnDemandSequence = {
	loading: PrepDoseEvent;
	plus24?: PrepDoseEvent;
	plus48?: PrepDoseEvent;
};

function buildOnDemandSequences(events: PrepDoseEvent[]): OnDemandSequence[] {
	const sorted = [...events].sort((a, b) => a.takenAt - b.takenAt);
	const sequences: OnDemandSequence[] = [];
	for (const event of sorted) {
		if (event.doseRole === "loading") {
			sequences.push({ loading: event });
			continue;
		}
		const current = sequences[sequences.length - 1];
		if (
			current === undefined ||
			event.takenAt - current.loading.takenAt > SEQUENCE_ORPHAN_WINDOW_MS
		) {
			continue;
		}
		if (event.doseRole === "plus24") current.plus24 = event;
		if (event.doseRole === "plus48") current.plus48 = event;
	}
	return sequences;
}

function computeOnDemandStatus(
	events: PrepDoseEvent[],
	now: number,
): PrepProtectionStatus {
	const sequences = buildOnDemandSequences(events);
	const seq = sequences[sequences.length - 1];
	if (seq === undefined) return { state: "unknown" };
	const onsetAt = seq.loading.takenAt + LOADING_ONSET_MS;
	if (now < onsetAt) return { state: "building", detail: "awaiting_plus24" };

	if (seq.plus48 !== undefined) {
		if (now - seq.plus48.takenAt <= COURSE_COMPLETE_GRACE_MS) {
			return { state: "protected", sinceMs: onsetAt };
		}
		return { state: "unprotected" };
	}

	if (seq.plus24 === undefined) {
		if (now <= seq.loading.takenAt + PLUS24_DUE_MS + FOLLOWUP_GRACE_MS) {
			return { state: "building", detail: "awaiting_plus24" };
		}
		return { state: "unprotected" };
	}

	if (now <= seq.loading.takenAt + PLUS48_DUE_MS + FOLLOWUP_GRACE_MS) {
		return { state: "building", detail: "awaiting_plus48" };
	}
	return { state: "unprotected" };
}

export function computeProtectionStatus(
	scheme: PrepScheme,
	events: readonly PrepDoseEvent[],
	now: number,
): PrepProtectionStatus {
	const relevant = events.filter((event) => event.scheme === scheme);
	return scheme === "daily"
		? computeDailyStatus(relevant, now)
		: computeOnDemandStatus(relevant, now);
}
