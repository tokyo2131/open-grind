import { afterEach, describe, expect, it } from "vitest";

import { appointmentsIcs } from "./ics";
import {
	addSexualHealthRecord,
	readSexualHealth,
	removeSexualHealthRecord,
	setPrepScheme,
} from "./store";

afterEach(() => {
	localStorage.clear();
});

describe("sexual health store", () => {
	it("logs a dose and a scheme", () => {
		setPrepScheme("on_demand");
		addSexualHealthRecord({
			category: "dose",
			occurredAtMs: 1,
			note: "",
			scheme: "on_demand",
			doseRole: "loading",
		});
		const store = readSexualHealth();
		expect(store.scheme).toBe("on_demand");
		expect(store.records).toHaveLength(1);
		removeSexualHealthRecord(store.records[0]!.id);
		expect(readSexualHealth().records).toHaveLength(0);
	});

	it("exports appointments as calendar events", () => {
		const ics = appointmentsIcs(
			[
				{
					id: "a1",
					category: "appointment",
					occurredAtMs: Date.UTC(2026, 0, 2, 15),
					note: "Clinic",
				},
			],
			"Appointment",
		);
		expect(ics).toContain("BEGIN:VEVENT");
		expect(ics).toContain("SUMMARY:Appointment");
		expect(ics).toContain("DESCRIPTION:Clinic");
	});
});
