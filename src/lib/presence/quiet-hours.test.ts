import { describe, expect, it } from "vitest";

import {
	formatQuietTime,
	parseQuietTime,
	quietHoursActive,
	quietHoursSchema,
} from "./quiet-hours";

const time = (hour: number, minute: number) =>
	new Date(2026, 11, 17, hour, minute).getTime();

describe("quiet hours", () => {
	it("pauses from the inclusive start to the exclusive end across midnight", () => {
		const schedule = { startMinute: 22 * 60 + 15, endMinute: 6 * 60 + 30 };
		expect(quietHoursActive(schedule, time(22, 14))).toBe(false);
		expect(quietHoursActive(schedule, time(22, 15))).toBe(true);
		expect(quietHoursActive(schedule, time(1, 0))).toBe(true);
		expect(quietHoursActive(schedule, time(6, 29))).toBe(true);
		expect(quietHoursActive(schedule, time(6, 30))).toBe(false);
	});

	it("also accepts a daytime window without changing what happens outside it", () => {
		const schedule = { startMinute: 540, endMinute: 585 };
		expect(quietHoursActive(schedule, time(8, 59))).toBe(false);
		expect(quietHoursActive(schedule, time(9, 0))).toBe(true);
		expect(quietHoursActive(schedule, time(9, 45))).toBe(false);
		expect(quietHoursActive(null, time(9, 12))).toBe(false);
	});

	it("round trips the minute value and rejects ambiguous or invalid times", () => {
		expect(parseQuietTime("00:00")).toBe(0);
		expect(parseQuietTime("23:59")).toBe(1439);
		expect(parseQuietTime("24:00")).toBeNull();
		expect(parseQuietTime("07:60")).toBeNull();
		expect(parseQuietTime("")).toBeNull();
		expect(formatQuietTime(487)).toBe("08:07");
		expect(
			quietHoursSchema.safeParse({ startMinute: 0, endMinute: 0 })
				.success,
		).toBe(false);
	});
});
