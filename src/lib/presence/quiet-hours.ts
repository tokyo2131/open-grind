import z from "zod";

import { now } from "#lib/util/clock.ts";

const minuteOfDay = z.int().min(0).max(1439);

export const quietHoursSchema = z
	.object({ startMinute: minuteOfDay, endMinute: minuteOfDay })
	.refine(({ startMinute, endMinute }) => startMinute !== endMinute);

export type QuietHours = z.infer<typeof quietHoursSchema>;

export function quietHoursActive(
	schedule: QuietHours | null | undefined,
	at = now(),
): boolean {
	if (!schedule) return false;
	const date = new Date(at);
	const minute = date.getHours() * 60 + date.getMinutes();
	const { startMinute: start, endMinute: end } = schedule;
	if (start === end) return false;
	return start < end
		? minute >= start && minute < end
		: minute >= start || minute < end;
}

export function parseQuietTime(value: string): number | null {
	const match = /^(\d{2}):(\d{2})$/.exec(value);
	const hours = Number(match?.[1]);
	const minutes = Number(match?.[2]);
	return !match || hours >= 24 || minutes >= 60 ? null : hours * 60 + minutes;
}

export function formatQuietTime(minute: number): string {
	return [Math.floor(minute / 60), minute % 60]
		.map((part) => String(part).padStart(2, "0"))
		.join(":");
}
