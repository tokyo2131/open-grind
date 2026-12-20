import type { SexualHealthRecord } from "./store.ts";

function stamp(ms: number): string {
	return new Date(ms)
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d{3}Z$/, "Z");
}

function escapeText(value: string): string {
	return value
		.replaceAll("\\", "\\\\")
		.replaceAll(";", "\\;")
		.replaceAll(",", "\\,")
		.replaceAll("\n", "\\n");
}

export function appointmentsIcs(
	records: readonly SexualHealthRecord[],
	title: string,
): string {
	const events = records
		.filter((record) => record.category === "appointment")
		.map((record) => {
			const start = stamp(record.occurredAtMs);
			const end = stamp(record.occurredAtMs + 60 * 60 * 1000);
			return [
				"BEGIN:VEVENT",
				`UID:${record.id}@nightgilt.local`,
				`DTSTAMP:${start}`,
				`DTSTART:${start}`,
				`DTEND:${end}`,
				`SUMMARY:${escapeText(title)}`,
				`DESCRIPTION:${escapeText(record.note)}`,
				"END:VEVENT",
			].join("\r\n");
		});
	return [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Nightgilt//Sexual Health//EN",
		...events,
		"END:VCALENDAR",
		"",
	].join("\r\n");
}
