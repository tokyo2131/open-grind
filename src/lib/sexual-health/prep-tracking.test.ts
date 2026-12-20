import { describe, expect, it } from "vitest";

import { computeProtectionStatus } from "./prep-tracking";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("computeProtectionStatus", () => {
	it("reports unknown with no daily doses", () => {
		expect(computeProtectionStatus("daily", [], 0)).toEqual({
			state: "unknown",
		});
	});

	it("reports protected after seven daily doses", () => {
		const events = Array.from({ length: 7 }, (_, index) => ({
			takenAt: index * DAY,
			scheme: "daily" as const,
			doseRole: "daily" as const,
		}));
		expect(
			computeProtectionStatus("daily", events, 6 * DAY + HOUR),
		).toEqual({ state: "protected", sinceMs: 0 });
	});

	it("reports unprotected when the last daily dose is stale", () => {
		expect(
			computeProtectionStatus(
				"daily",
				[{ takenAt: 0, scheme: "daily", doseRole: "daily" }],
				3 * DAY,
			),
		).toEqual({ state: "unprotected" });
	});

	it("tracks an on-demand 2-1-1 course", () => {
		const loading = {
			takenAt: 0,
			scheme: "on_demand" as const,
			doseRole: "loading" as const,
		};
		expect(
			computeProtectionStatus("on_demand", [loading], HOUR).state,
		).toBe("building");
		expect(
			computeProtectionStatus(
				"on_demand",
				[
					loading,
					{ takenAt: DAY, scheme: "on_demand", doseRole: "plus24" },
					{
						takenAt: 2 * DAY,
						scheme: "on_demand",
						doseRole: "plus48",
					},
				],
				2 * DAY + HOUR,
			).state,
		).toBe("protected");
	});
});
